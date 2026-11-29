package ke.co.primegramx.launcher.search

import android.Manifest
import android.content.ContentUris
import android.content.Context
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.provider.ContactsContract
import android.provider.MediaStore
import androidx.compose.runtime.Immutable
import androidx.core.content.ContextCompat
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

@Immutable
data class ContactResult(val id: Long, val name: String, val lookupUri: Uri, val hasPhone: Boolean)

@Immutable
data class FileResult(val uri: Uri, val name: String, val mimeType: String)

/** Contacts and media files on the phone. Queries run only while you type, and nothing is sent anywhere. */
class DeviceSearch(private val context: Context) {

    val contactPermission = Manifest.permission.READ_CONTACTS

    /** Photos, videos and music. Android does not let a launcher read other documents. */
    val filePermissions: Array<String> =
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            arrayOf(
                Manifest.permission.READ_MEDIA_IMAGES,
                Manifest.permission.READ_MEDIA_VIDEO,
                Manifest.permission.READ_MEDIA_AUDIO,
            )
        } else {
            arrayOf(Manifest.permission.READ_EXTERNAL_STORAGE)
        }

    private fun granted(permission: String) =
        ContextCompat.checkSelfPermission(context, permission) == PackageManager.PERMISSION_GRANTED

    fun canReadContacts() = granted(contactPermission)

    fun canReadFiles() = filePermissions.any(::granted)

    suspend fun contacts(query: String, limit: Int = 4): List<ContactResult> = withContext(Dispatchers.IO) {
        if (!canReadContacts()) return@withContext emptyList<ContactResult>()
        runCatching {
            val uri = Uri.withAppendedPath(ContactsContract.Contacts.CONTENT_FILTER_URI, Uri.encode(query))
            val columns = arrayOf(
                ContactsContract.Contacts._ID,
                ContactsContract.Contacts.LOOKUP_KEY,
                ContactsContract.Contacts.DISPLAY_NAME_PRIMARY,
                ContactsContract.Contacts.HAS_PHONE_NUMBER,
            )
            context.contentResolver.query(uri, columns, null, null, null)?.use { cursor ->
                buildList {
                    while (size < limit && cursor.moveToNext()) {
                        val id = cursor.getLong(0)
                        val name = cursor.getString(2) ?: continue
                        val lookup = ContactsContract.Contacts.getLookupUri(id, cursor.getString(1))
                        add(ContactResult(id, name, lookup, cursor.getInt(3) > 0))
                    }
                }
            }.orEmpty()
        }.getOrDefault(emptyList())
    }

    /** The contact's main number, for the dialler. */
    suspend fun phoneNumber(contactId: Long): String? = withContext(Dispatchers.IO) {
        runCatching {
            context.contentResolver.query(
                ContactsContract.CommonDataKinds.Phone.CONTENT_URI,
                arrayOf(ContactsContract.CommonDataKinds.Phone.NUMBER),
                "${ContactsContract.CommonDataKinds.Phone.CONTACT_ID} = ?",
                arrayOf(contactId.toString()),
                "${ContactsContract.CommonDataKinds.Phone.IS_SUPER_PRIMARY} DESC",
            )?.use { if (it.moveToFirst()) it.getString(0) else null }
        }.getOrNull()
    }

    suspend fun files(query: String, limit: Int = 5): List<FileResult> = withContext(Dispatchers.IO) {
        if (!canReadFiles()) return@withContext emptyList<FileResult>()
        runCatching {
            val collection = MediaStore.Files.getContentUri("external")
            val columns = arrayOf(
                MediaStore.Files.FileColumns._ID,
                MediaStore.Files.FileColumns.DISPLAY_NAME,
                MediaStore.Files.FileColumns.MIME_TYPE,
            )
            val pattern = "%" + query.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%"
            context.contentResolver.query(
                collection,
                columns,
                "${MediaStore.Files.FileColumns.DISPLAY_NAME} LIKE ? ESCAPE '\\'",
                arrayOf(pattern),
                "${MediaStore.Files.FileColumns.DATE_MODIFIED} DESC",
            )?.use { cursor ->
                buildList {
                    while (size < limit && cursor.moveToNext()) {
                        val name = cursor.getString(1) ?: continue
                        val mimeType = cursor.getString(2) ?: continue // folders have none
                        add(FileResult(ContentUris.withAppendedId(collection, cursor.getLong(0)), name, mimeType))
                    }
                }
            }.orEmpty()
        }.getOrDefault(emptyList())
    }
}
