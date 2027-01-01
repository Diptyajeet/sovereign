// Single source of truth for exercises: the server uses MET values for calories,
// the client uses the rest for the guided player.
// MET values are rounded from the 2024 Compendium of Physical Activities.
export const EXERCISES = [
  { id: 'pushup', name: 'Push-ups', group: 'Upper body', met: 3.8, mode: 'reps', sets: 3, amount: 12, cue: 'Keep a straight line from head to heels. Lower until your chest nearly meets the floor.' },
  { id: 'squat', name: 'Squats', group: 'Lower body', met: 5, mode: 'reps', sets: 3, amount: 15, cue: 'Push your hips back, keep your heels down and your chest tall.' },
  { id: 'lunge', name: 'Lunges', group: 'Lower body', met: 3.8, mode: 'reps', sets: 3, amount: 12, cue: 'Step long, drop the back knee and drive up through the front heel.' },
  { id: 'plank', name: 'Plank', group: 'Core', met: 2.8, mode: 'time', sets: 3, amount: 40, cue: 'Brace your stomach, squeeze your glutes and keep breathing.' },
  { id: 'crunch', name: 'Crunches', group: 'Core', met: 2.8, mode: 'reps', sets: 3, amount: 15, cue: 'Lift with your ribs, not your neck. Lower slowly.' },
  { id: 'bridge', name: 'Glute bridge', group: 'Lower body', met: 2.8, mode: 'reps', sets: 3, amount: 15, cue: 'Press through your heels and pause for a beat at the top.' },
  { id: 'jacks', name: 'Jumping jacks', group: 'Cardio', met: 7.5, mode: 'time', sets: 3, amount: 45, cue: 'Land softly and keep a steady rhythm.' },
  { id: 'climber', name: 'Mountain climbers', group: 'Cardio', met: 7.5, mode: 'time', sets: 3, amount: 30, cue: 'Hands under shoulders, hips level, drive the knees.' },
  { id: 'burpee', name: 'Burpees', group: 'Full body', met: 7.5, mode: 'reps', sets: 3, amount: 8, cue: 'Squat, kick back, return, reach high. Step instead of jumping if you need to.' },
  { id: 'run', name: 'Running', group: 'Cardio', met: 9, mode: 'time', sets: 1, amount: 1200, cue: 'Settle into a pace where you could still speak a short sentence.' },
  { id: 'cycle', name: 'Cycling', group: 'Cardio', met: 7, mode: 'time', sets: 1, amount: 1800, cue: 'Keep the cadence smooth and your shoulders relaxed.' },
  { id: 'yoga', name: 'Yoga flow', group: 'Mobility', met: 3, mode: 'time', sets: 1, amount: 900, cue: 'Move with your breath: one movement per inhale or exhale.' },
  { id: 'stretch', name: 'Stretching', group: 'Mobility', met: 2.3, mode: 'time', sets: 1, amount: 480, cue: 'Ease into each stretch. Hold it, never bounce.' },
];

export const ROUTINES = [
  { id: 'r-foundation', name: 'Foundation', group: 'Full body', met: 4.2, items: ['squat', 'pushup', 'bridge', 'plank'], blurb: 'The four movements everything else is built on.' },
  { id: 'r-furnace', name: 'Furnace', group: 'Cardio', met: 7.5, items: ['jacks', 'climber', 'burpee'], blurb: 'Short, hot intervals with quick recoveries.' },
  { id: 'r-pillar', name: 'Pillar', group: 'Core', met: 3, items: ['plank', 'crunch', 'climber', 'bridge'], blurb: 'Core strength and a steadier spine.' },
];

/** Any routine the person made. 3.5 METs is the Compendium's value for resistance training with varied exercises. */
export const OWN = { id: 'custom', name: 'Own routine', group: 'Full body', met: 3.5 };
export const ALL_WORKOUTS = [...EXERCISES, ...ROUTINES];
export const findWorkout = (id) => (id === OWN.id ? OWN : ALL_WORKOUTS.find((w) => w.id === id));

/** Gross energy cost: MET x 3.5 x kg / 200 per minute. An estimate, not a measurement. */
export const burnKcal = (met, kg, minutes) => Math.round(((met * 3.5 * kg) / 200) * minutes);
/** Roughly 350 kcal per 10,000 steps at 70 kg. */
export const stepKcal = (steps, kg) => Math.round(steps * kg * 0.0005);
