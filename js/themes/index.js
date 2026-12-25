/**
 * Picks the theme module for the stored theme. Each module default-exports one object with this
 * interface; app.js calls nothing else that is theme-specific. base.js has a plain version of every member.
 *
 * Markup (each returns an HTML string):
 *   startButton({ sessionsThisWeek, weeklyGoal })  The START control. Contains one [data-action="start"].
 *   restDial({ label })      The rest timer. Root has [data-rest-dial] and contains [data-timer-text]; an
 *                            optional [data-timer-ring] circle with pathLength="1" gets its dash offset set.
 *                            app.js sets the classes .ending (last 10 s) and .ready on the root.
 *   faceIcon(value)          Icon for rating 1–5. app.js renders the button and the label.
 *   ratingColor(value)       CSS colour for rating 1–5, set as --face-color on the face button.
 *   figureOverlay()          Extra elements laid over every 3D figure container.
 *
 * Behaviour:
 *   mount()                  Once at start-up, for global layers such as an animated background.
 *   transition({ kind, container, update })
 *                            Swaps the view inside container. Must call update() once; update() renders the
 *                            next .view. kind is 'none', 'forward', 'back', 'phase' (a step inside an
 *                            exercise), 'start' (from START) or 'rate' (a face was chosen; the face has the
 *                            class .locked and .faces has .has-choice).
 *   enter(view, context)     After every render. context: { screen, phase, kind, entering, rating,
 *                            restRemainingMs() (null when no rest runs), restTotalMs }.
 *                            entering is false for a re-render in place, such as opening a set for editing.
 *   press(target, event)     On every tap of a [data-action] element, before the action runs.
 *   rollOptions              Options for rollNumber() in motion.js when a stepper value changes.
 *
 * Shared markup hooks: a new view has .is-entering until the next render; staggered items carry --i;
 * numbers that may count up carry data-count (and data-count-from); see countUp() in motion.js. A chart sets
 * --chart-line-gradient, which a theme may use as the line's stroke.
 */
import { currentTheme } from '../theme.js';
import aurora from './aurora.js';
import holo from './holo.js';

const THEME_MODULES = { holo, aurora };

export const activeTheme = THEME_MODULES[currentTheme()];
