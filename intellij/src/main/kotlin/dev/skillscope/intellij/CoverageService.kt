package dev.skillscope.intellij

import com.intellij.icons.AllIcons
import com.intellij.openapi.Disposable
import com.intellij.openapi.components.Service
import com.intellij.openapi.editor.Editor
import com.intellij.openapi.editor.EditorFactory
import com.intellij.openapi.editor.event.EditorFactoryEvent
import com.intellij.openapi.editor.event.EditorFactoryListener
import com.intellij.openapi.editor.markup.GutterIconRenderer
import com.intellij.openapi.editor.markup.HighlighterLayer
import com.intellij.openapi.editor.markup.RangeHighlighter
import com.intellij.openapi.fileEditor.FileDocumentManager
import com.intellij.openapi.project.Project
import javax.swing.Icon

data class Verdict(val line: Int, val endLine: Int, val verdict: String, val reason: String, val text: String)

/** F-26 for IntelliJ: paints followed / skipped / not applicable marks in the gutter of SKILL.md. */
@Service(Service.Level.PROJECT)
class CoverageService(private val project: Project) : Disposable {
    private val verdicts = mutableMapOf<String, Pair<String, List<Verdict>>>() // path -> (run label, verdicts)
    private val highlighters = mutableMapOf<Editor, MutableList<RangeHighlighter>>()

    init {
        EditorFactory.getInstance().addEditorFactoryListener(object : EditorFactoryListener {
            override fun editorCreated(event: EditorFactoryEvent) = paint(event.editor)
            override fun editorReleased(event: EditorFactoryEvent) {
                highlighters.remove(event.editor)
            }
        }, this)
    }

    fun show(skillPath: String, runLabel: String, list: List<Verdict>) {
        verdicts[skillPath] = runLabel to list
        EditorFactory.getInstance().allEditors.forEach(::paint)
    }

    fun clear() {
        verdicts.clear()
        EditorFactory.getInstance().allEditors.forEach(::paint)
    }

    private fun paint(editor: Editor) {
        if (editor.project != null && editor.project != project) return
        highlighters.remove(editor)?.forEach { editor.markupModel.removeHighlighter(it) }
        val path = FileDocumentManager.getInstance().getFile(editor.document)?.path ?: return
        val (label, list) = verdicts[path] ?: return
        val doc = editor.document
        val added = mutableListOf<RangeHighlighter>()
        for (v in list) {
            if (v.line >= doc.lineCount) continue
            val end = minOf(v.endLine, doc.lineCount - 1)
            val h = editor.markupModel.addRangeHighlighter(
                doc.getLineStartOffset(v.line), doc.getLineEndOffset(end), HighlighterLayer.ADDITIONAL_SYNTAX, null,
                com.intellij.openapi.editor.markup.HighlighterTargetArea.LINES_IN_RANGE,
            )
            h.gutterIconRenderer = VerdictIcon(v, label)
            added += h
        }
        highlighters[editor] = added
    }

    override fun dispose() {
        highlighters.forEach { (e, hs) -> hs.forEach { e.markupModel.removeHighlighter(it) } }
        highlighters.clear()
    }

    private class VerdictIcon(private val v: Verdict, private val label: String) : GutterIconRenderer() {
        override fun getIcon(): Icon = when (v.verdict) {
            "followed" -> AllIcons.RunConfigurations.TestPassed
            "skipped" -> AllIcons.RunConfigurations.TestFailed
            "unclear" -> AllIcons.RunConfigurations.TestUnknown
            else -> AllIcons.RunConfigurations.TestIgnored
        }
        override fun getTooltipText() = "<html><b>${v.verdict.replace('_', ' ')}</b>: ${v.reason.replace("<", "&lt;")}<br><i>$label</i></html>"
        override fun equals(other: Any?) = other is VerdictIcon && other.v == v
        override fun hashCode() = v.hashCode()
    }
}
