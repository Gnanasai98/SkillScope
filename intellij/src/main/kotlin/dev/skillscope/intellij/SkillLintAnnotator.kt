package dev.skillscope.intellij

import com.intellij.codeInsight.intention.IntentionAction
import com.intellij.codeInsight.intention.PriorityAction
import com.intellij.lang.annotation.AnnotationHolder
import com.intellij.lang.annotation.ExternalAnnotator
import com.intellij.lang.annotation.HighlightSeverity
import com.intellij.openapi.command.WriteCommandAction
import com.intellij.openapi.diagnostic.logger
import com.intellij.openapi.editor.Document
import com.intellij.openapi.editor.Editor
import com.intellij.openapi.project.Project
import com.intellij.openapi.util.TextRange
import com.intellij.psi.PsiDocumentManager
import com.intellij.psi.PsiFile
import java.io.File

/** Lints SKILL.md with the core rule engine (via the bundled CLI) and shows results as editor annotations. */
class SkillLintAnnotator : ExternalAnnotator<SkillLintAnnotator.Input, List<Issue>>() {
    data class Input(val path: String, val text: String, val dir: File)

    override fun collectInformation(file: PsiFile, editor: Editor, hasErrors: Boolean): Input? = collectInformation(file)

    override fun collectInformation(file: PsiFile): Input? {
        if (!isSkillFile(file.name) || !SkillScopeSettings.get().state.lintEnabled) return null
        val vf = file.virtualFile ?: return null
        // Files not on the local disk (scratch, remote, in-memory) still lint, just without reference checks.
        val dir = vf.parent?.path?.let(::File)?.takeIf { vf.isInLocalFileSystem && it.isDirectory } ?: File(System.getProperty("java.io.tmpdir"))
        return Input(vf.path, file.text, dir)
    }

    override fun doAnnotate(input: Input): List<Issue> {
        val result = try {
            SkillScopeCli.run(listOf("lint", "--format", "json", "--stdin-filename", input.path), input.dir, stdin = input.text)
        } catch (e: Exception) {
            LOG.warn("SkillScope lint failed to start. Is Node.js installed? (${e.message})")
            return emptyList()
        }
        if (result.exitCode !in 0..1) {
            LOG.warn("SkillScope lint failed: ${result.stderr.take(500)}")
            return emptyList()
        }
        return try {
            LintModel.parse(result.stdout)
        } catch (e: Exception) {
            LOG.warn("Could not read SkillScope output: ${e.message}")
            emptyList()
        }
    }

    override fun apply(file: PsiFile, issues: List<Issue>, holder: AnnotationHolder) {
        val doc = PsiDocumentManager.getInstance(file.project).getDocument(file) ?: return
        for (issue in issues) {
            val range = toTextRange(doc, issue.range)
            val severity = when (issue.severity) {
                "error" -> HighlightSeverity.ERROR
                "warning" -> HighlightSeverity.WARNING
                "info" -> HighlightSeverity.WEAK_WARNING
                else -> HighlightSeverity.INFORMATION
            }
            val firstLine = issue.message.lineSequence().first()
            var builder = holder.newAnnotation(severity, "$firstLine [${issue.ruleId}]")
                .range(range)
                .tooltip("<html>${escape(issue.message).replace("\n", "<br>")}<br><i>SkillScope ${issue.ruleId}</i></html>")
            if (range.isEmpty) builder = builder.afterEndOfLine()
            for (fix in issue.fixes) builder = builder.withFix(ApplyFix(fix))
            builder.create()
        }
    }

    private class ApplyFix(private val fix: Fix) : IntentionAction, PriorityAction {
        override fun getText() = fix.title
        override fun getFamilyName() = "SkillScope quick fix"
        override fun isAvailable(project: Project, editor: Editor?, file: PsiFile?) = true
        override fun startInWriteAction() = false
        override fun getPriority() = PriorityAction.Priority.HIGH
        override fun invoke(project: Project, editor: Editor?, file: PsiFile?) {
            val doc = file?.let { PsiDocumentManager.getInstance(project).getDocument(it) } ?: return
            WriteCommandAction.runWriteCommandAction(project, fix.title, "SkillScope", {
                // Apply from the end so earlier offsets stay valid.
                for (e in fix.edits.sortedByDescending { toOffset(doc, it.range.start) }) {
                    val r = toTextRange(doc, e.range)
                    doc.replaceString(r.startOffset, r.endOffset, e.newText)
                }
            }, file)
        }
    }

    companion object {
        private val LOG = logger<SkillLintAnnotator>()

        fun isSkillFile(name: String) = name.equals("SKILL.md", ignoreCase = true)

        fun toOffset(doc: Document, p: Pos): Int {
            if (doc.lineCount == 0 || p.line >= doc.lineCount) return doc.textLength
            val start = doc.getLineStartOffset(p.line)
            return minOf(start + p.column, doc.getLineEndOffset(p.line))
        }

        fun toTextRange(doc: Document, s: Span): TextRange {
            val a = toOffset(doc, s.start)
            val b = toOffset(doc, s.end)
            return TextRange(minOf(a, b), maxOf(a, b))
        }

        private fun escape(s: String) = s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
    }
}
