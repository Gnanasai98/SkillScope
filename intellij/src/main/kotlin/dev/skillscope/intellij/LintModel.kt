package dev.skillscope.intellij

import com.google.gson.JsonParser

data class Pos(val line: Int, val column: Int)
data class Span(val start: Pos, val end: Pos)
data class Edit(val range: Span, val newText: String)
data class Fix(val title: String, val edits: List<Edit>)
data class Issue(val ruleId: String, val severity: String, val message: String, val range: Span, val fixes: List<Fix>)

/** Reads `skillscope lint --format json` output. */
object LintModel {
    fun parse(json: String): List<Issue> {
        val root = JsonParser.parseString(json).asJsonObject
        val files = root.getAsJsonArray("files") ?: return emptyList()
        return files.flatMap { f ->
            f.asJsonObject.getAsJsonArray("issues").map { i ->
                val o = i.asJsonObject
                Issue(
                    ruleId = o.get("ruleId").asString,
                    severity = o.get("severity").asString,
                    message = o.get("message").asString,
                    range = span(o.getAsJsonObject("range")),
                    fixes = o.getAsJsonArray("fixes")?.map { fx ->
                        val fo = fx.asJsonObject
                        Fix(fo.get("title").asString, fo.getAsJsonArray("edits").map { e ->
                            val eo = e.asJsonObject
                            Edit(span(eo.getAsJsonObject("range")), eo.get("newText").asString)
                        })
                    } ?: emptyList(),
                )
            }
        }
    }

    private fun span(o: com.google.gson.JsonObject): Span {
        fun pos(p: com.google.gson.JsonObject) = Pos(p.get("line").asInt, p.get("column").asInt)
        return Span(pos(o.getAsJsonObject("start")), pos(o.getAsJsonObject("end")))
    }
}
