package ke.co.primegramx.studio.ui.editor

import ke.co.primegramx.studio.timeline.AuroraEdit
import ke.co.primegramx.studio.timeline.AuroraOp
import ke.co.primegramx.studio.timeline.AuroraResult
import ke.co.primegramx.studio.timeline.Brief

// Aurora's edits: the part of EditorViewModel that puts them on the timeline.

/**
 * Makes the changes Aurora asked for about the project in [brief], so that one undo takes all of them
 * back. Null when the project was changed after Aurora was asked: its times would no longer fit.
 */
fun EditorViewModel.applyAurora(brief: Brief, ops: List<AuroraOp>): AuroraResult? {
    pause()
    finish()
    val project = projectId ?: return null
    if (edit != brief.edit) return null
    val beats = (state.value.beats as? Beats.Found)?.moments.orEmpty()
    val result = AuroraEdit.apply(brief, ops, project, beats)
    change(selected = null) { result.edit }
    return result
}
