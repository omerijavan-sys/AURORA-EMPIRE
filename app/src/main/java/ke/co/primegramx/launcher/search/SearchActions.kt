package ke.co.primegramx.launcher.search

import androidx.compose.runtime.Stable

/** What a search result can do. MainActivity implements it. */
@Stable
interface SearchActions {
    fun openContact(contact: ContactResult)
    fun callContact(contact: ContactResult)
    fun openFile(file: FileResult)
    fun openSetting(entry: SettingEntry)
    fun searchWeb(query: String)
    fun copy(text: String)
    fun openOwnAppInfo()
}
