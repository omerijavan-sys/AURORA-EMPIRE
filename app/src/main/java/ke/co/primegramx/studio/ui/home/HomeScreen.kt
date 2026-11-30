package ke.co.primegramx.studio.ui.home

import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.asPaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.State
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.repeatOnLifecycle
import ke.co.primegramx.studio.data.AspectRatio
import ke.co.primegramx.studio.data.TemplateCategory
import ke.co.primegramx.studio.ui.components.SparkIcon
import ke.co.primegramx.studio.ui.components.StudioButton
import ke.co.primegramx.studio.ui.theme.Brand
import kotlinx.coroutines.delay

@Composable
fun HomeScreen(
    state: HomeUiState,
    /** True while videos shared by another app are being brought in. */
    adding: Boolean,
    notice: String?,
    onNoticeShown: () -> Unit,
    onCreate: (String, AspectRatio, TemplateCategory?) -> Unit,
    onOpen: (Long) -> Unit,
    onRename: (Long, String) -> Unit,
    onDuplicate: (Long) -> Unit,
    onDelete: (Long) -> Unit,
    onSaveTemplate: (Long, String) -> Unit,
    onUseTemplate: (Long, List<Uri>) -> Unit,
    onRenameTemplate: (Long, String) -> Unit,
    onDeleteTemplate: (Long) -> Unit,
    /** Opens a project with the AI edit panel showing. */
    onAiEdit: (Long) -> Unit,
) {
    var creating by rememberSaveable { mutableStateOf(false) }
    var template by rememberSaveable { mutableStateOf<TemplateCategory?>(null) }
    var menuFor by rememberSaveable { mutableStateOf<Long?>(null) }
    // "Create template": first a project is chosen, then the template is named.
    var choosingProject by rememberSaveable { mutableStateOf(false) }
    var choosingForAi by rememberSaveable { mutableStateOf(false) }
    var templateFrom by rememberSaveable { mutableStateOf<Long?>(null) }
    var templateMenu by rememberSaveable { mutableStateOf<Long?>(null) }
    // The template waiting for its videos.
    var filling by rememberSaveable { mutableStateOf<Long?>(null) }
    // Android's own picker, so the app needs no permission to see the gallery.
    val picker = rememberLauncherForActivityResult(ActivityResultContracts.PickMultipleVisualMedia()) { uris ->
        filling?.let { onUseTemplate(it, uris) }
        filling = null
    }
    val snackbar = remember { SnackbarHostState() }
    val now by rememberNow()
    val insets = WindowInsets.safeDrawing.asPaddingValues()

    LaunchedEffect(notice) {
        if (notice != null) {
            snackbar.showSnackbar(notice)
            onNoticeShown()
        }
    }

    Box(
        Modifier
            .fillMaxSize()
            .background(Brand.Black)
            // A faint purple light behind the top of the screen.
            .drawBehind {
                val middle = Offset(size.width * 0.2f, 0f)
                drawCircle(
                    Brush.radialGradient(
                        listOf(Brand.Purple.copy(alpha = 0.22f), Color.Transparent),
                        center = middle,
                        radius = size.width,
                    ),
                    radius = size.width,
                    center = middle,
                )
            },
    ) {
        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(
                top = insets.calculateTopPadding() + 16.dp,
                bottom = insets.calculateBottomPadding() + 24.dp,
            ),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            item(key = "title") { Title() }
            if (adding) {
                item(key = "adding") { Adding() }
            }
            item(key = "actions") {
                Column(
                    Modifier.padding(horizontal = 20.dp, vertical = 8.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    StudioButton(
                        text = "New project",
                        icon = Icons.Filled.Add,
                        onClick = {
                            template = null
                            creating = true
                        },
                        modifier = Modifier.fillMaxWidth().height(72.dp),
                    )
                    StudioButton(
                        text = "AI edit",
                        icon = SparkIcon,
                        quiet = true,
                        onClick = { choosingForAi = true },
                        modifier = Modifier.fillMaxWidth(),
                    )
                }
            }
            item(key = "templates-title") { SectionTitle("Templates") }
            item(key = "templates") {
                TemplatesRow(
                    mine = state.templates,
                    onCreate = { choosingProject = true },
                    onOpen = { templateMenu = it.id },
                    onPick = {
                        template = it
                        creating = true
                    },
                )
            }
            item(key = "projects-title") {
                SectionTitle("My projects", count = state.projects.size.takeIf { it > 0 })
            }
            if (state.loaded && state.projects.isEmpty()) {
                item(key = "empty") { NoProjects() }
            }
            items(state.projects, key = { it.id }) { project ->
                ProjectCard(
                    project = project,
                    now = now,
                    onOpen = { onOpen(project.id) },
                    onMore = { menuFor = project.id },
                    modifier = Modifier.animateItem().padding(horizontal = 20.dp),
                )
            }
            item(key = "primegram") {
                PrimegramCard(Modifier.padding(start = 20.dp, end = 20.dp, top = 16.dp))
            }
        }
        SnackbarHost(
            snackbar,
            Modifier.align(Alignment.BottomCenter).padding(bottom = insets.calculateBottomPadding()),
        )
    }

    if (creating) {
        NewProjectSheet(
            suggestedName = state.suggestedName,
            startingTemplate = template,
            onDismiss = { creating = false },
            onCreate = { name, aspect, chosen ->
                creating = false
                onCreate(name, aspect, chosen)
            },
        )
    }

    state.projects.firstOrNull { it.id == menuFor }?.let { project ->
        ProjectMenu(
            project = project,
            onDismiss = { menuFor = null },
            onRename = { onRename(project.id, it) },
            onDuplicate = { onDuplicate(project.id) },
            onSaveAsTemplate = { templateFrom = project.id },
            onDelete = { onDelete(project.id) },
        )
    }

    if (choosingProject) {
        ChooseProjectSheet(
            projects = state.projects,
            onChoose = {
                choosingProject = false
                templateFrom = it.id
            },
            onDismiss = { choosingProject = false },
        )
    }

    if (choosingForAi) {
        ChooseProjectSheet(
            projects = state.projects,
            onChoose = {
                choosingForAi = false
                onAiEdit(it.id)
            },
            onDismiss = { choosingForAi = false },
            title = "AI edit",
            prompt = "Choose the project for Aurora to edit.",
            none = "AI edit works on a project with videos. Make one first, then come back here.",
        )
    }

    state.projects.firstOrNull { it.id == templateFrom }?.let { project ->
        SaveTemplateDialog(
            project = project,
            onSave = { onSaveTemplate(project.id, it) },
            onDismiss = { templateFrom = null },
        )
    }

    state.templates.firstOrNull { it.id == templateMenu }?.let { chosen ->
        TemplateMenu(
            template = chosen,
            onUse = {
                templateMenu = null
                filling = chosen.id
                picker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.VideoOnly))
            },
            onRename = { onRenameTemplate(chosen.id, it) },
            onDelete = { onDeleteTemplate(chosen.id) },
            onDismiss = { templateMenu = null },
        )
    }
}

/** The current time, refreshed while the screen is showing so "5 min ago" stays true. */
@Composable
private fun rememberNow(): State<Long> {
    val time = remember { mutableLongStateOf(System.currentTimeMillis()) }
    val owner = LocalLifecycleOwner.current
    LaunchedEffect(owner) {
        owner.lifecycle.repeatOnLifecycle(Lifecycle.State.RESUMED) {
            while (true) {
                time.longValue = System.currentTimeMillis()
                delay(20_000)
            }
        }
    }
    return time
}

@Composable
private fun Title() {
    Row(Modifier.padding(horizontal = 20.dp), verticalAlignment = Alignment.CenterVertically) {
        Box(Modifier.size(width = 6.dp, height = 28.dp).background(Brand.Gradient, RoundedCornerShape(3.dp)))
        Spacer(Modifier.width(12.dp))
        Text(
            "Aurora Studio",
            style = MaterialTheme.typography.headlineMedium,
            color = Brand.Text,
            modifier = Modifier.semantics { heading() },
        )
    }
}

@Composable
private fun SectionTitle(text: String, count: Int? = null) {
    Row(
        Modifier.padding(start = 20.dp, end = 20.dp, top = 16.dp),
        verticalAlignment = Alignment.Bottom,
    ) {
        Text(
            text,
            style = MaterialTheme.typography.titleLarge,
            color = Brand.Text,
            modifier = Modifier.semantics { heading() },
        )
        if (count != null) {
            Spacer(Modifier.width(8.dp))
            Text("$count", style = MaterialTheme.typography.titleMedium, color = Brand.Muted)
        }
    }
}

/** Shown while videos shared by another app are copied in. */
@Composable
private fun Adding() {
    Row(
        Modifier.fillMaxWidth().padding(horizontal = 20.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        CircularProgressIndicator(color = Brand.Blue, strokeWidth = 3.dp, modifier = Modifier.size(24.dp))
        Spacer(Modifier.width(12.dp))
        Text(
            "Adding the shared video…",
            style = MaterialTheme.typography.bodyLarge,
            color = Brand.Text,
            modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite },
        )
    }
}

@Composable
private fun NoProjects() {
    Column(
        Modifier.fillMaxWidth().padding(horizontal = 32.dp, vertical = 28.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Text("No projects yet", style = MaterialTheme.typography.titleMedium, color = Brand.Text)
        Spacer(Modifier.height(4.dp))
        Text(
            "Tap New project or pick a template to start one.",
            style = MaterialTheme.typography.bodyMedium,
            color = Brand.Muted,
            textAlign = TextAlign.Center,
        )
    }
}
