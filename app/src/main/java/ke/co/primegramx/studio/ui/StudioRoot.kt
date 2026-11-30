package ke.co.primegramx.studio.ui

import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.spring
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.animation.togetherWith
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.saveable.rememberSaveableStateHolder
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import ke.co.primegramx.studio.ui.aurora.AuroraViewModel
import ke.co.primegramx.studio.ui.editor.EditorScreen
import ke.co.primegramx.studio.ui.editor.EditorViewModel
import ke.co.primegramx.studio.ui.home.HomeScreen
import ke.co.primegramx.studio.ui.home.HomeViewModel

/** Two screens for now: home, and the project that is open. */
@Composable
fun StudioRoot(viewModel: HomeViewModel, editor: EditorViewModel, aurora: AuroraViewModel) {
    val state by viewModel.state.collectAsStateWithLifecycle()
    val openId by viewModel.openProjectId.collectAsStateWithLifecycle()
    val adding by viewModel.adding.collectAsStateWithLifecycle()
    val notice by viewModel.notice.collectAsStateWithLifecycle()
    val open = state.projects.firstOrNull { it.id == openId }

    BackHandler(enabled = open != null, onBack = viewModel::closeProject)

    // Keeps each screen's scroll position while the other one is showing.
    val screens = rememberSaveableStateHolder()

    AnimatedContent(
        targetState = open?.id,
        transitionSpec = {
            val settle = spring<Float>(stiffness = Spring.StiffnessMediumLow)
            (fadeIn(settle) + scaleIn(settle, initialScale = 0.96f)) togetherWith fadeOut(settle)
        },
        label = "screen",
    ) { id ->
        screens.SaveableStateProvider(id ?: "home") {
            val project = state.projects.firstOrNull { it.id == id }
            if (project == null) {
                HomeScreen(
                    state = state,
                    adding = adding,
                    notice = notice,
                    onNoticeShown = viewModel::noticeShown,
                    onCreate = viewModel::create,
                    onOpen = viewModel::openProject,
                    onRename = viewModel::rename,
                    onDuplicate = viewModel::duplicate,
                    onDelete = viewModel::delete,
                    onSaveTemplate = viewModel::saveTemplate,
                    onUseTemplate = viewModel::useTemplate,
                    onRenameTemplate = viewModel::renameTemplate,
                    onDeleteTemplate = viewModel::deleteTemplate,
                    onAiEdit = { projectId ->
                        aurora.openPanelFor(projectId)
                        viewModel.openProject(projectId)
                    },
                )
            } else {
                EditorScreen(project = project, editor = editor, aurora = aurora, onBack = viewModel::closeProject)
            }
        }
    }
}
