package dev.skillscope.intellij

import com.intellij.openapi.options.Configurable
import com.intellij.ui.components.JBCheckBox
import com.intellij.ui.components.JBPasswordField
import com.intellij.ui.components.JBTextField
import com.intellij.util.ui.FormBuilder
import javax.swing.JComponent
import javax.swing.JPanel

/** Settings > Tools > SkillScope. */
class SkillScopeConfigurable : Configurable {
    private val node = JBTextField()
    private val testModel = JBTextField()
    private val judgeModel = JBTextField()
    private val ollama = JBTextField()
    private val lint = JBCheckBox("Lint SKILL.md files as you type")
    private val anthropic = JBPasswordField()
    private val openai = JBPasswordField()
    private var panel: JPanel? = null

    override fun getDisplayName() = "SkillScope"

    override fun createComponent(): JComponent {
        anthropic.emptyText.text = "Stored in the IDE password safe"
        openai.emptyText.text = "Stored in the IDE password safe"
        panel = FormBuilder.createFormBuilder()
            .addLabeledComponent("Node.js executable:", node)
            .addComponent(lint)
            .addSeparator()
            .addLabeledComponent("Test model:", testModel)
            .addLabeledComponent("Judge model:", judgeModel)
            .addLabeledComponent("Ollama base URL:", ollama)
            .addSeparator()
            .addLabeledComponent("Anthropic API key:", anthropic)
            .addLabeledComponent("OpenAI API key:", openai)
            .addComponentFillVertically(JPanel(), 0)
            .panel
        reset()
        return panel!!
    }

    override fun isModified(): Boolean {
        val s = SkillScopeSettings.get().state
        return node.text != s.nodePath || testModel.text != s.testModel || judgeModel.text != s.judgeModel ||
            ollama.text != s.ollamaBaseUrl || lint.isSelected != s.lintEnabled ||
            anthropic.password.isNotEmpty() || openai.password.isNotEmpty()
    }

    override fun apply() {
        val s = SkillScopeSettings.get().state
        s.nodePath = node.text.trim().ifEmpty { "node" }
        s.testModel = testModel.text.trim()
        s.judgeModel = judgeModel.text.trim()
        s.ollamaBaseUrl = ollama.text.trim()
        s.lintEnabled = lint.isSelected
        if (anthropic.password.isNotEmpty()) SkillScopeSettings.setApiKey("anthropic", String(anthropic.password))
        if (openai.password.isNotEmpty()) SkillScopeSettings.setApiKey("openai", String(openai.password))
        anthropic.text = ""
        openai.text = ""
    }

    override fun reset() {
        val s = SkillScopeSettings.get().state
        node.text = s.nodePath
        testModel.text = s.testModel
        judgeModel.text = s.judgeModel
        ollama.text = s.ollamaBaseUrl
        lint.isSelected = s.lintEnabled
        anthropic.text = ""
        openai.text = ""
    }
}
