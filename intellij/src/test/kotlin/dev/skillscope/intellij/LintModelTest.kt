package dev.skillscope.intellij

import com.intellij.openapi.editor.impl.DocumentImpl
import org.junit.Assert.assertEquals
import org.junit.Test

class LintModelTest {
    @Test
    fun parsesCliJson() {
        val json = """{"files":[{"file":"SKILL.md","issues":[{"ruleId":"vague-wording","severity":"warning","message":"Vague","range":{"start":{"line":4,"column":2},"end":{"line":4,"column":7}},
            "fixes":[{"title":"Remove \"Maybe\"","edits":[{"range":{"start":{"line":4,"column":2},"end":{"line":4,"column":8}},"newText":""}]}]}],"score":90}],"errors":0,"warnings":1}"""
        val issues = LintModel.parse(json)
        assertEquals(1, issues.size)
        assertEquals("vague-wording", issues[0].ruleId)
        assertEquals(Pos(4, 2), issues[0].range.start)
        assertEquals("Remove \"Maybe\"", issues[0].fixes[0].title)
    }

    @Test
    fun mapsLinesAndColumnsToOffsets() {
        val doc = DocumentImpl("ab\ncde\n")
        assertEquals(4, SkillLintAnnotator.toOffset(doc, Pos(1, 1)))
        assertEquals(7, SkillLintAnnotator.toOffset(doc, Pos(5, 0)))
        assertEquals(6, SkillLintAnnotator.toOffset(doc, Pos(1, 99)))
    }
}
