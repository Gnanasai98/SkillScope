package dev.skillscope.intellij

import com.google.gson.JsonParser
import com.intellij.execution.filters.TextConsoleBuilderFactory
import com.intellij.execution.ui.ConsoleView
import com.intellij.execution.ui.ConsoleViewContentType
import com.intellij.notification.NotificationGroupManager
import com.intellij.notification.NotificationType
import com.intellij.openapi.actionSystem.ActionUpdateThread
import com.intellij.openapi.actionSystem.AnAction
import com.intellij.openapi.actionSystem.AnActionEvent
import com.intellij.openapi.actionSystem.CommonDataKeys
import com.intellij.openapi.application.ApplicationManager
import com.intellij.openapi.fileEditor.FileDocumentManager
import com.intellij.openapi.progress.ProgressIndicator
import com.intellij.openapi.progress.Task
import com.intellij.openapi.project.Project
import com.intellij.openapi.vfs.VirtualFile
import com.intellij.openapi.wm.ToolWindowManager
import com.intellij.ui.content.ContentFactory
import java.io.File

/** Runs the tests in a skill.test.yaml with the bundled CLI and paints instruction coverage. */
class RunSkillTestsAction : AnAction() {
    override fun getActionUpdateThread() = ActionUpdateThread.BGT

    override fun update(e: AnActionEvent) {
        e.presentation.isEnabledAndVisible = e.getData(CommonDataKeys.VIRTUAL_FILE)?.let(::isTestFile) == true
    }

    override fun actionPerformed(e: AnActionEvent) {
        val project = e.project ?: return
        val file = e.getData(CommonDataKeys.VIRTUAL_FILE)?.takeIf(::isTestFile) ?: return
        FileDocumentManager.getInstance().saveAllDocuments()
        val console = console(project)
        console.clear()
        console.print("Running ${file.name}…\n", ConsoleViewContentType.SYSTEM_OUTPUT)
        val settings = SkillScopeSettings.get().state
        object : Task.Backgroundable(project, "Running skill tests", true) {
            override fun run(indicator: ProgressIndicator) {
                val args = mutableListOf("test", "--format", "json", file.path)
                if (settings.testModel.isNotBlank()) args += listOf("--model", settings.testModel)
                if (settings.judgeModel.isNotBlank()) args += listOf("--judge", settings.judgeModel)
                val result = SkillScopeCli.run(args, File(file.parent.path), withKeys = true, timeoutMs = 30 * 60_000, indicator = indicator)
                ApplicationManager.getApplication().invokeLater { report(project, console, result) }
            }
        }.queue()
    }

    private fun report(project: Project, console: ConsoleView, result: CliResult) {
        if (result.stdout.isBlank()) {
            console.print(result.stderr.ifBlank { "SkillScope CLI exited with code ${result.exitCode}" } + "\n", ConsoleViewContentType.ERROR_OUTPUT)
            notify(project, "Skill tests could not run: ${result.stderr.lineSequence().firstOrNull() ?: "see the SkillScope tool window"}", NotificationType.ERROR)
            return
        }
        val root = JsonParser.parseString(result.stdout).asJsonObject
        var passed = 0
        var failed = 0
        for (suite in root.getAsJsonArray("suites")) {
            val s = suite.asJsonObject
            console.print("\n${s.get("file").asString}\n", ConsoleViewContentType.SYSTEM_OUTPUT)
            for (summary in s.getAsJsonArray("summaries")) {
                val t = summary.asJsonObject
                val ok = t.get("status").asString == "passed"
                if (ok) passed++ else failed++
                val runs = t.getAsJsonArray("runs")
                console.print("  ${if (ok) "✓" else "✗"} ${t.get("testName").asString}" + (if (runs.size() > 1) " (pass rate ${(t.get("passRate").asDouble * 100).toInt()}%)" else "") + "\n",
                    if (ok) ConsoleViewContentType.NORMAL_OUTPUT else ConsoleViewContentType.ERROR_OUTPUT)
                for (r in runs) {
                    val run = r.asJsonObject
                    run.get("error")?.takeIf { !it.isJsonNull }?.let { console.print("      error: ${it.asString}\n", ConsoleViewContentType.ERROR_OUTPUT) }
                    for (a in run.getAsJsonArray("assertions")) {
                        val ao = a.asJsonObject
                        if (!ao.get("pass").asBoolean) console.print("      ✗ ${ao.get("label").asString}: ${ao.get("message").asString}\n", ConsoleViewContentType.ERROR_OUTPUT)
                    }
                    val cov = run.getAsJsonObject("coverage") ?: continue
                    val verdicts = cov.getAsJsonArray("verdicts").map {
                        val v = it.asJsonObject
                        Verdict(v.get("line").asInt, v.get("endLine").asInt, v.get("verdict").asString, v.get("reason").asString, v.get("text").asString)
                    }
                    console.print("      coverage ${cov.get("percent")?.takeIf { !it.isJsonNull }?.asString ?: "n/a"}%\n", ConsoleViewContentType.NORMAL_OUTPUT)
                    verdicts.filter { it.verdict == "skipped" }.forEach {
                        console.print("        skipped L${it.line + 1}: ${it.text.take(80)} (${it.reason})\n", ConsoleViewContentType.LOG_WARNING_OUTPUT)
                    }
                    run.get("skillPath")?.takeIf { !it.isJsonNull }?.asString?.let { path ->
                        project.getService(CoverageService::class.java).show(path, "${t.get("testName").asString} run ${run.get("attempt").asInt}", verdicts)
                    }
                }
            }
        }
        val cost = root.get("costUsd")?.takeIf { !it.isJsonNull }?.asDouble
        console.print("\n$passed passed, $failed failed" + (cost?.let { ", cost $%.4f".format(it) } ?: "") + "\n", ConsoleViewContentType.SYSTEM_OUTPUT)
        notify(project, "Skill tests: $passed passed, $failed failed", if (failed == 0) NotificationType.INFORMATION else NotificationType.WARNING)
    }

    companion object {
        fun isTestFile(f: VirtualFile) = !f.isDirectory && (f.name == "skill.test.yaml" || f.name.endsWith(".skill.test.yaml"))

        private val consoles = mutableMapOf<Project, ConsoleView>()

        fun console(project: Project): ConsoleView {
            consoles[project]?.let { return it }
            val view = TextConsoleBuilderFactory.getInstance().createBuilder(project).console
            val tw = ToolWindowManager.getInstance(project).getToolWindow("SkillScope")!!
            tw.contentManager.addContent(ContentFactory.getInstance().createContent(view.component, "Tests", false))
            tw.show()
            consoles[project] = view
            return view
        }

        fun notify(project: Project, text: String, type: NotificationType) {
            NotificationGroupManager.getInstance().getNotificationGroup("SkillScope").createNotification(text, type).notify(project)
        }
    }
}

class ClearCoverageAction : AnAction() {
    override fun actionPerformed(e: AnActionEvent) {
        e.project?.getService(CoverageService::class.java)?.clear()
    }
}
