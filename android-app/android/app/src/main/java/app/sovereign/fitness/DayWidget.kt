package app.sovereign.fitness

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.view.View
import android.widget.RemoteViews
import java.text.NumberFormat

/** Today's steps, water and calories on the home screen. With app lock on, it shows no numbers. */
class DayWidget : AppWidgetProvider() {
    override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) = manager.updateAppWidget(ids, view(context))

    companion object {
        fun update(c: Context) {
            val manager = AppWidgetManager.getInstance(c) ?: return // Some phones have no widgets.
            val me = ComponentName(c, DayWidget::class.java)
            if (manager.getAppWidgetIds(me).isNotEmpty()) manager.updateAppWidget(me, view(c))
        }
        private fun view(c: Context): RemoteViews {
            val v = RemoteViews(c.packageName, R.layout.widget); val store = StepStore.get(c); val n = NumberFormat.getIntegerInstance()
            v.setOnClickPendingIntent(R.id.widget, PendingIntent.getActivity(c, 0, Intent(c, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE))
            val goal = store.goal; val hidden = AppLock.on(c)
            v.setViewVisibility(R.id.widget_day, if (hidden || goal == 0) View.GONE else View.VISIBLE)
            v.setViewVisibility(R.id.widget_note, if (hidden || goal == 0) View.VISIBLE else View.GONE)
            v.setTextViewText(R.id.widget_note, c.getString(if (hidden) R.string.widget_locked else R.string.widget_empty))
            if (hidden || goal == 0) return v
            val steps = store.totalToday(); val day = store.day
            v.setTextViewText(R.id.widget_steps, n.format(steps))
            v.setTextViewText(R.id.widget_goal, c.getString(R.string.widget_goal, n.format(goal)))
            v.setProgressBar(R.id.widget_bar, goal, steps.coerceAtMost(goal), false)
            v.setTextViewText(R.id.widget_water, c.getString(R.string.widget_water, day.water, day.waterGoal))
            v.setTextViewText(R.id.widget_food, c.getString(R.string.widget_food, n.format(day.kcal), n.format(day.kcalGoal)))
            return v
        }
    }
}
