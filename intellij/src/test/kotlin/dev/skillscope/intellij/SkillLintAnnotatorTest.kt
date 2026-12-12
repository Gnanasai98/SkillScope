package dev.skillscope.intellij

import com.intellij.lang.annotation.HighlightSeverity
import com.intellij.testFramework.fixtures.BasePlatformTestCase

/** Runs the real annotator, which calls the bundled CLI with Node.js, inside a test IDE. */
class SkillLintAnnotatorTest : BasePlatformTestCase() {
    fun testAnnotatesAndFixesSkillFile() {
        myFixture.configureByText(
            "SKILL.md",
            "---\nname: demo\ndescription: Says hello. Use when the user asks for a greeting.\n---\n\n# Demo\n\n- Maybe greet the user by name.\n",
        )
        val infos = myFixture.doHighlighting()
        val vague = infos.find { it.description?.contains("vague-wording") == true }
        assertNotNull("expected a vague-wording warning, got ${infos.map { it.description }}", vague)
        assertEquals(HighlightSeverity.WARNING, vague!!.severity)
        assertEquals("Maybe", myFixture.file.text.substring(vague.startOffset, vague.endOffset))

        val fix = myFixture.getAllQuickFixes().first { it.text == "Remove \"Maybe\"" }
        myFixture.launchAction(fix)
        assertTrue(myFixture.editor.document.text.contains("- greet the user by name."))
    }

    fun testIgnoresOtherMarkdownFiles() {
        myFixture.configureByText("README.md", "- Maybe do it.\n")
        assertTrue(myFixture.doHighlighting().none { it.description?.contains("vague-wording") == true })
    }
}
