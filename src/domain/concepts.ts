/** "STEERING_ASSIST_INTERRUPTION" -> "steering assist interruption". Used wherever a concept is shown to people. */
export const conceptName = (concept: string): string => concept.toLowerCase().split('_').join(' ');
