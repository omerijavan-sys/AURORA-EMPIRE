package ke.co.primegramx.launcher.data

import androidx.room.withTransaction
import ke.co.primegramx.launcher.data.db.HomeItemEntity
import ke.co.primegramx.launcher.data.db.LauncherDatabase
import kotlinx.coroutines.flow.Flow

class HomeRepository(private val database: LauncherDatabase) {
    private val dao = database.homeDao()

    val items: Flow<List<HomeItemEntity>> = dao.observeAll()

    suspend fun move(appKey: String, target: Int) = database.withTransaction {
        val before = dao.getAll().associate { it.appKey to it.cell }
        val after = GridMath.move(before, appKey, target)
        dao.upsert(after.filter { before[it.key] != it.value }.map { HomeItemEntity(it.key, it.value) })
    }

    /** Puts the app in the first empty cell. False when the screen is full. */
    suspend fun add(appKey: String): Boolean = database.withTransaction {
        val items = dao.getAll()
        if (items.any { it.appKey == appKey }) return@withTransaction true
        val cell = GridMath.firstFreeCell(items.map { it.cell }) ?: return@withTransaction false
        dao.upsert(listOf(HomeItemEntity(appKey, cell)))
        true
    }

    suspend fun remove(appKey: String) = dao.delete(appKey)

    /** Drops icons of an uninstalled package for one user profile. */
    suspend fun removeMatching(keyPrefix: String, keySuffix: String) = database.withTransaction {
        dao.getAll()
            .filter { it.appKey.startsWith(keyPrefix) && it.appKey.endsWith(keySuffix) }
            .forEach { dao.delete(it.appKey) }
    }
}
