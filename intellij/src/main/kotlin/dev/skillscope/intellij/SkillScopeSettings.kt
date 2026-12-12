package dev.skillscope.intellij

import com.intellij.credentialStore.CredentialAttributes
import com.intellij.credentialStore.Credentials
import com.intellij.credentialStore.generateServiceName
import com.intellij.ide.passwordSafe.PasswordSafe
import com.intellij.openapi.application.ApplicationManager
import com.intellij.openapi.components.PersistentStateComponent
import com.intellij.openapi.components.Service
import com.intellij.openapi.components.State
import com.intellij.openapi.components.Storage

/** Non-secret settings. API keys are kept in the IDE's PasswordSafe, never here. */
@Service(Service.Level.APP)
@State(name = "SkillScopeSettings", storages = [Storage("skillscope.xml")])
class SkillScopeSettings : PersistentStateComponent<SkillScopeSettings.State> {
    data class State(
        var nodePath: String = "node",
        var testModel: String = "claude-sonnet-5-5",
        var judgeModel: String = "claude-haiku-5-5",
        var ollamaBaseUrl: String = "http://localhost:11434/v1",
        var lintEnabled: Boolean = true,
    )

    private var state = State()
    override fun getState(): State = state
    override fun loadState(s: State) {
        state = s
    }

    companion object {
        fun get(): SkillScopeSettings = ApplicationManager.getApplication().getService(SkillScopeSettings::class.java)

        private fun attrs(provider: String) = CredentialAttributes(generateServiceName("SkillScope", provider))

        fun apiKey(provider: String): String? = PasswordSafe.instance.getPassword(attrs(provider))?.takeIf { it.isNotBlank() }

        fun setApiKey(provider: String, key: String?) {
            PasswordSafe.instance.set(attrs(provider), if (key.isNullOrBlank()) null else Credentials(provider, key))
        }
    }
}
