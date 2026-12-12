package dev.skillscope.intellij

import com.intellij.execution.configurations.GeneralCommandLine
import com.intellij.execution.process.CapturingProcessHandler
import com.intellij.openapi.progress.ProgressIndicator
import java.io.File
import java.nio.charset.StandardCharsets
import java.nio.file.Files
import java.nio.file.StandardCopyOption

data class CliResult(val exitCode: Int, val stdout: String, val stderr: String)

/**
 * Runs the SkillScope CLI that ships inside the plugin, so the IntelliJ plugin reuses
 * the same core engine as VS Code. Needs Node.js 20 or later on the machine.
 */
object SkillScopeCli {
    @Volatile
    private var extracted: File? = null

    private fun script(): File {
        extracted?.takeIf { it.exists() }?.let { return it }
        synchronized(this) {
            extracted?.takeIf { it.exists() }?.let { return it }
            val stream = SkillScopeCli::class.java.getResourceAsStream("/cli/skillscope.cjs")
                ?: error("The SkillScope CLI is missing from the plugin build.")
            val file = Files.createTempFile("skillscope-", ".cjs").toFile()
            file.deleteOnExit()
            stream.use { Files.copy(it, file.toPath(), StandardCopyOption.REPLACE_EXISTING) }
            extracted = file
            return file
        }
    }

    fun run(
        args: List<String>,
        workDir: File,
        stdin: String? = null,
        withKeys: Boolean = false,
        timeoutMs: Int = 15_000,
        indicator: ProgressIndicator? = null,
    ): CliResult {
        val settings = SkillScopeSettings.get().state
        val cmd = GeneralCommandLine(settings.nodePath, script().absolutePath)
            .withParameters(args)
            .withWorkDirectory(workDir)
            .withCharset(StandardCharsets.UTF_8)
            .withParentEnvironmentType(GeneralCommandLine.ParentEnvironmentType.CONSOLE)
        if (withKeys) {
            SkillScopeSettings.apiKey("anthropic")?.let { cmd.withEnvironment("ANTHROPIC_API_KEY", it) }
            SkillScopeSettings.apiKey("openai")?.let { cmd.withEnvironment("OPENAI_API_KEY", it) }
            cmd.withEnvironment("OLLAMA_BASE_URL", settings.ollamaBaseUrl)
        }
        val handler = CapturingProcessHandler(cmd)
        if (stdin != null) {
            handler.processInput.use { it.write(stdin.toByteArray(StandardCharsets.UTF_8)) }
        }
        val out = if (indicator != null) handler.runProcessWithProgressIndicator(indicator, timeoutMs) else handler.runProcess(timeoutMs)
        if (out.isTimeout) return CliResult(-1, out.stdout, "SkillScope CLI timed out")
        return CliResult(out.exitCode, out.stdout, out.stderr)
    }
}
