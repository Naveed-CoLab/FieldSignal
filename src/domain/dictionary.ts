import { normalizeText } from './normalize';
import type { ConceptMatch } from './types';

/**
 * Curated symptom dictionary (docs/04_SIGNAL_ENGINE.md, step 2).
 * Maps approved phrases to canonical symptom concepts, only when the required
 * context is present and no exclusion applies. Entries are versioned together.
 */

export interface DictionaryEntry {
  id: string;
  concept: string;
  /** Regex source, matched against normalised text. */
  pattern: string;
  /** Regex source that must also match somewhere in the text, or null. */
  requiredContext: string | null;
  /** Regex sources; if any matches anywhere in the text, the entry does not apply. */
  exclusions: string[];
  /**
   * Regex sources tested only near the matched phrase. If one matches there, that occurrence is
   * skipped. Used to keep look-alikes apart, for example "brake assist lost" from steering assist.
   */
  nearbyExclusions?: string[];
  owner: string;
  rationale: string;
  examples: { text: string; matches: boolean }[];
}

export interface SymptomDictionary {
  version: string;
  /**
   * How many words on each side of a matched phrase are searched for the required context.
   * Long narratives mention many parts; the context must be close to the symptom phrase to count.
   */
  contextWindowWords?: number;
  entries: DictionaryEntry[];
}

export const DEFAULT_CONTEXT_WINDOW_WORDS = 10;

/**
 * Negation guard: a symptom phrase preceded within a few words by a negation
 * ("no loss of assist", "did not cut out") is not treated as the symptom.
 */
const NEGATION_BEFORE =
  /\b(no|not|never|without|didnt|doesnt|isnt|wasnt|cannot|cant|none|unrelated|excluding|excluded|excludes)\b(?:\s+\w+){0,3}\s*$|\b(ruled out|rules out|rule out|rather than|instead of|free of|free from)(?:\s+\w+){0,2}\s*$/;

/** The same idea after the phrase: "loss of assist ruled out", "assist dropout not observed". */
const NEGATION_AFTER = /^\s*(?:\w+\s+){0,3}(ruled out|not observed|not found|not present|was excluded|were excluded|is excluded)\b/;

/**
 * Hypothetical guard: "the engine may stall", "this could lead to overheating", "risk of fire".
 * The writer is describing what might happen, not reporting that it did, so the phrase is neither
 * an asserted symptom nor a negated one. "would" and "will" are left out on purpose: people use them
 * for things that do happen ("it would stall at every junction").
 */
const HYPOTHETICAL_BEFORE =
  /\b(may|might|could|can cause|can lead to|leads? to|leading to|results? in|resulting in|risk of|potential\w*|possible|possibly|possibility of|afraid|fear\w*|in case of|prevent\w*|avoid\w*)\b(?:\s+\w+){0,3}\s*$/;

const isHypothetical = (norm: string, index: number): boolean => HYPOTHETICAL_BEFORE.test(norm.slice(0, index));

/** True when the phrase at [index, index + length) is negated or set aside by its surroundings. */
const isNegated = (norm: string, index: number, length: number): boolean =>
  NEGATION_BEFORE.test(norm.slice(0, index)) || NEGATION_AFTER.test(norm.slice(index + length));

/** Ways people write "does not" once apostrophes are removed by normalisation. */
const NOT = String.raw`(wont|will not|would not|wouldnt|does not|doesnt|do not|dont|did not|didnt|fail(s|ed|ing)? to|unable to|cannot|cant|could not|couldnt|refus(es|ed) to)`;

const STEERING_ASSIST =String.raw`\b(steering|eps|power steering)\b.*\bassist\w*|\bassist\w*\b.*\b(steering|eps)\b|\bassist\w*\b`;

export const STARTER_DICTIONARY: SymptomDictionary = {
  version: 'dict-0.2.1',
  contextWindowWords: DEFAULT_CONTEXT_WINDOW_WORDS,
  entries: [
    {
      id: 'steer-assist-interrupt-1',
      concept: 'STEERING_ASSIST_INTERRUPTION',
      pattern: String.raw`\b(cuts? (out|off)|cut(ting)? (out|off)|drop(s|ped|ping)? ?out|dropout|intermittent loss of|loss of|loss|lost|loses|losing|disappear(s|ed)?|interruption|interrupted|goes away|went away)\b`,
      requiredContext: STEERING_ASSIST,
      exclusions: [],
      nearbyExclusions: [String.raw`\b(brake|braking|hill(?: start)?|lane(?: keep\w*)?|emergency|cruise) assist\w*\b`],
      owner: 'quality-engineering',
      rationale: 'Different phrasings of power-steering assist being interrupted. Requires assist context so "loss of" alone never maps.',
      examples: [
        { text: 'Intermittent loss of steering assist during a low speed turn', matches: true },
        { text: 'Steering assistance cuts out during parking manoeuvre', matches: true },
        { text: 'Intermittent EPS assist loss at low vehicle speed', matches: true },
        { text: 'Loss of coolant after long drive', matches: false },
        { text: 'No loss of assist observed', matches: false },
      ],
    },
    {
      id: 'steer-effort-high-1',
      concept: 'STEERING_EFFORT_HIGH',
      pattern: String.raw`\b(hard to turn|heavy steering|steering (is |was |feels |felt |became |becomes )?(very )?(heavy|stiff)|stiff steering|increased steering effort|high steering effort)\b`,
      requiredContext: null,
      exclusions: [],
      owner: 'quality-engineering',
      rationale: 'Constant high steering effort. Deliberately a different concept from assist interruption.',
      examples: [
        { text: 'Heavy steering at all speeds since new', matches: true },
        { text: 'Steering assistance cuts out during parking', matches: false },
      ],
    },
    {
      id: 'steer-vibration-1',
      concept: 'STEERING_VIBRATION',
      pattern: String.raw`\b(vibrat\w+|shimmy|shak(e|es|ing)|judder\w*)\b`,
      requiredContext: String.raw`\b(steering|wheel|column)\b`,
      exclusions: [],
      owner: 'quality-engineering',
      rationale: 'Vibration felt through the steering wheel or column.',
      examples: [{ text: 'Steering wheel vibration at highway speed', matches: true }],
    },
    {
      id: 'brake-pedal-soft-1',
      concept: 'BRAKE_PEDAL_SOFT',
      pattern: String.raw`\b(soft|spongy|sinks?|sinking|long travel|goes to (the )?floor|low pedal)\b`,
      requiredContext: String.raw`\b(brake|pedal)\b`,
      exclusions: [],
      owner: 'quality-engineering',
      rationale: 'Soft or sinking brake pedal feel.',
      examples: [{ text: 'Brake pedal feels spongy after cold start', matches: true }],
    },
    {
      id: 'brake-noise-1',
      concept: 'BRAKE_NOISE',
      pattern: String.raw`\b(squeal\w*|squeak\w*|grind\w*|scrap(e|es|ing)|groan\w*|click\w*|clunk\w*|(abnormal|loud|strange|unusual) (noise|sound))\b`,
      requiredContext: String.raw`\b(brak\w+|breaks?|caliper|pads?|disc|rotors?)\b`,
      exclusions: [],
      owner: 'quality-engineering',
      rationale: 'Audible brake noise. "breaks" is accepted as context because it is a common misspelling of brakes.',
      examples: [{ text: 'Loud squealing from front brakes when stopping', matches: true }],
    },
    {
      id: 'thermal-overheat-1',
      concept: 'MODULE_OVERHEAT',
      pattern: String.raw`\b(overheat\w*|over heat\w*|gets? (very )?hot|too hot|thermal (issue|shutdown|cutout|event)|hot to (the )?touch)\b`,
      requiredContext: String.raw`\b(module|unit|ecu|controller|inverter|charger)\b`,
      exclusions: [],
      owner: 'quality-engineering',
      rationale: 'Electronic module running hot. Symptom similarity only; never a root-cause statement.',
      examples: [{ text: 'Control unit gets hot after 20 minutes', matches: true }],
    },
    {
      id: 'steer-noise-1',
      concept: 'STEERING_NOISE',
      pattern: String.raw`\b(clunk\w*|knock\w*|click\w*|pop(s|ped|ping)?|creak\w*|groan\w*|whin(e|es|ing))\b`,
      requiredContext: String.raw`\b(steering|column|rack|tie rod)\b`,
      exclusions: [],
      owner: 'quality-engineering',
      rationale: 'Mechanical noise located at the steering system.',
      examples: [
        { text: 'Clunking noise from the steering column when turning', matches: true },
        { text: 'Knocking from the rear axle over bumps', matches: false },
      ],
    },
    {
      id: 'vehicle-pull-1',
      concept: 'VEHICLE_PULLS_TO_SIDE',
      pattern: String.raw`\b(pull(s|ed|ing)? (hard |sharply |slightly )?to (the |one )?(left|right|side)|drift(s|ed|ing)? to (the |one )?(left|right|side)|veer(s|ed|ing)? (to the )?(left|right))\b`,
      requiredContext: null,
      exclusions: [],
      owner: 'quality-engineering',
      rationale: 'Vehicle does not track straight. The phrase is specific enough to need no extra context.',
      examples: [
        { text: 'Car pulls to the left under braking', matches: true },
        { text: 'Pulled over to check the tyres', matches: false },
      ],
    },
    {
      id: 'brake-vibration-1',
      concept: 'BRAKE_VIBRATION',
      pattern: String.raw`\b(vibrat\w+|pulsat\w+|puls(e|es|ing)|judder\w*|shudder\w*|shak(e|es|ing))\b`,
      requiredContext: String.raw`\b(brak\w+|breaks?|rotors?|discs?)\b`,
      exclusions: [],
      owner: 'quality-engineering',
      rationale: 'Vibration or pulsation felt while braking. Separate from brake noise and from steering vibration.',
      examples: [
        { text: 'Brake pedal pulsates when stopping from motorway speed', matches: true },
        { text: 'Steering wheel vibration at highway speed above 110', matches: false },
      ],
    },
    {
      id: 'brake-wear-1',
      concept: 'BRAKE_PREMATURE_WEAR',
      pattern: String.raw`\b(wear(s|ing)? (out )?(very |too |so )?(quick\w*|fast\w*|prematurely|early|unevenly)|worn (out|down|to the metal|quickly|prematurely|unevenly)|premature\w* wear\w*|wear(s|ing)? out)\b`,
      requiredContext: String.raw`\b(brak\w+|breaks?|pads?|rotors?|discs?)\b`,
      exclusions: [],
      owner: 'quality-engineering',
      rationale: 'Brake pads or discs reported as wearing out early. A reported observation, not a measured wear rate.',
      examples: [
        { text: 'Rear brake pads worn out at 14,000 miles', matches: true },
        { text: 'Tyres wearing unevenly on the inside edge', matches: false },
      ],
    },
    {
      id: 'brake-grab-1',
      concept: 'BRAKE_GRAB_OR_LOCK',
      pattern: String.raw`\b(grab(s|bed|bing)?|lock(s|ed|ing)? up|seiz(e|es|ed|ing))\b`,
      requiredContext: String.raw`\b(brak\w+|breaks?|caliper\w*)\b`,
      exclusions: [],
      owner: 'quality-engineering',
      rationale: 'Brakes bite abruptly, lock or seize.',
      examples: [
        { text: 'Brakes grab abruptly at low speed and are hard to modulate', matches: true },
        { text: 'Seat belt locks up when leaning forward', matches: false },
      ],
    },
    {
      id: 'display-fault-1',
      concept: 'DISPLAY_FREEZE_OR_BLANK',
      pattern: String.raw`\b(freez\w+|froze\w*|blank|black|goes dark|went dark|reboot\w*|restart\w*|unresponsive|not respond\w*|stops? responding|flicker\w*|lock(s|ed)? up)\b`,
      requiredContext: String.raw`\b(screen|display|infotainment|head unit|touchscreen|cluster|radio|navigation)\b`,
      exclusions: [],
      owner: 'quality-engineering',
      rationale: 'A screen or head unit that freezes, restarts or goes blank.',
      examples: [
        { text: 'Infotainment screen freezes and reboots during navigation', matches: true },
        { text: 'Engine restarts after a few seconds at junctions', matches: false },
      ],
    },
    {
      id: 'camera-image-1',
      concept: 'CAMERA_IMAGE_FAULT',
      pattern: String.raw`\b(flicker\w*|blank|black|no image|no picture|blurr?\w*|distort\w+|freez\w+|frozen|not display\w*|fail(s|ed)? to display|not work\w*|${NOT} work|stop(s|ped)? working)\b`,
      requiredContext: String.raw`\b(camera|rear ?view)\b`,
      exclusions: [],
      owner: 'quality-engineering',
      rationale: 'Camera image missing or degraded.',
      examples: [
        { text: 'Rear camera image flickers when reverse gear is selected', matches: true },
        { text: 'Rear camera lens cover is scratched', matches: false },
      ],
    },
    {
      id: 'battery-drain-1',
      concept: 'BATTERY_DRAIN',
      pattern: String.raw`\b(drain\w*|flat|dead|dies|died|discharg\w+|wont hold (a )?charge|not holding (a )?charge|loses charge|goes flat)\b`,
      requiredContext: String.raw`\b(battery|batteries|12v|12 volt)\b`,
      exclusions: [],
      owner: 'quality-engineering',
      rationale: 'Battery found discharged. Says nothing about what drew the current.',
      examples: [
        { text: 'Battery drains overnight, car needs a jump start', matches: true },
        { text: 'Flat tyre after hitting a kerb', matches: false },
      ],
    },
    {
      id: 'no-start-1',
      concept: 'NO_START',
      pattern: String.raw`\b(${NOT} (start|crank|turn over)|no start|no crank|non start\w*|not starting|hard to start|difficult to start)\b`,
      requiredContext: null,
      exclusions: [],
      owner: 'quality-engineering',
      rationale: 'Vehicle does not start or is hard to start.',
      examples: [
        { text: 'Engine wont start after standing overnight', matches: true },
        { text: 'Start stop system works normally', matches: false },
      ],
    },
    {
      id: 'motive-power-1',
      concept: 'LOSS_OF_MOTIVE_POWER',
      pattern: String.raw`\b(stall(s|ed|ing)?|cuts? out|cut(ting)? out|shuts? (off|down)|shut(ting)? (off|down)|dies|died|loses? (all )?power|lost (all )?power|loss of (motive |engine |drive )?power|power loss)\b`,
      requiredContext: String.raw`\b(engine|motor|vehicle|car|truck|idle|idling|driving|accelerat\w+)\b`,
      exclusions: [],
      nearbyExclusions: [
        String.raw`\bassist\w*\b`,
        String.raw`\bpower (steering|window\w*|seat\w*|lift ?gate|tail ?gate|door\w*|outlet|mirror\w*|brak\w+)\b`,
        String.raw`\b(radio|screen|display|camera|audio|speaker\w*|bluetooth)\b`,
        String.raw`\bbatter(y|ies) (dies|died)\b`,
        String.raw`\b(at the pump|nozzle)\b`,
      ],
      owner: 'quality-engineering',
      rationale: 'Engine or drive stops or loses power while in use. Look-alikes (assist, powered accessories, audio) are excluded near the phrase.',
      examples: [
        { text: 'Engine stalls when coming to a stop at junctions', matches: true },
        { text: 'Vehicle lost power on the motorway and coasted to the hard shoulder', matches: true },
        { text: 'Radio cuts out while driving the car on rough roads', matches: false },
        { text: 'Steering assist cuts out while driving the car slowly', matches: false },
      ],
    },
    {
      id: 'shift-quality-1',
      concept: 'TRANSMISSION_SHIFT_QUALITY',
      pattern: String.raw`\b(harsh\w*|hard shift\w*|rough\w*|jerk\w*|jolt\w*|slam\w*|delay\w*|hesitat\w+|slip(s|ped|ping)?|shudder\w*|bang(s|ed|ing)?|lurch\w*)\b`,
      requiredContext: String.raw`\b(shift\w*|gear\w*|transmission|gearbox|clutch|downshift\w*|upshift\w*)\b`,
      exclusions: [],
      owner: 'quality-engineering',
      rationale: 'Poor gear change quality: harsh, delayed or slipping.',
      examples: [
        { text: 'Harsh downshift from third to second gear when slowing', matches: true },
        { text: 'Gear lever knob came loose', matches: false },
      ],
    },
    {
      id: 'fluid-leak-1',
      concept: 'FLUID_LEAK',
      pattern: String.raw`\b(leak\w*|seep\w*|drip\w*|weep\w*)\b`,
      requiredContext: String.raw`\b(oil|coolant|antifreeze|fluid|fuel|petrol|diesel|gasoline|radiator|damper\w*|shock absorber\w*)\b`,
      exclusions: [],
      owner: 'quality-engineering',
      rationale: 'Operating fluid leaking. Water entering the cabin is a separate concept.',
      examples: [
        { text: 'Oil leak from the rear main seal', matches: true },
        { text: 'Loss of coolant after long drive', matches: false },
      ],
    },
    {
      id: 'water-ingress-1',
      concept: 'WATER_INGRESS',
      pattern: String.raw`\b(water (ingress|leak\w*|enter\w*|intrusion|getting in|comes? in|came in|pool\w*)|wet (carpet\w*|footwell\w*|floor\w*|seat\w*)|damp (carpet\w*|footwell\w*)|condensation|moisture|leak(s|ed|ing)? (water|when it rains|in (the )?rain))\b`,
      requiredContext: String.raw`\b(cabin|footwell\w*|carpet\w*|boot|trunk|lamp\w*|headlamp\w*|headlight\w*|tail ?lamp\w*|tail ?light\w*|door\w*|sunroof|floor\w*|interior|roof|windscreen|windshield|seal\w*)\b`,
      exclusions: [],
      owner: 'quality-engineering',
      rationale: 'Water or moisture where it should not be: cabin, luggage area or lamp units.',
      examples: [
        { text: 'Water ingress into the passenger footwell after heavy rain', matches: true },
        { text: 'Water pump replaced under warranty', matches: false },
      ],
    },
    {
      id: 'hvac-no-cooling-1',
      concept: 'AIR_CONDITIONING_NOT_COOLING',
      pattern: String.raw`\b(not cool\w*|no cold air|no cool air|warm air|hot air|not cold|stop(s|ped)? cooling|no cooling|not blowing cold|blow(s|ing)? (warm|hot)|only (warm|hot)|wont cool|doesnt cool|does not cool|fail(s|ed)? to cool|loss of cooling)\b`,
      requiredContext: String.raw`\b(ac|a c|air ?con\w*|climate|hvac|compressor|vent\w*|aircon)\b`,
      exclusions: [],
      owner: 'quality-engineering',
      rationale: 'Air conditioning does not cool.',
      examples: [
        { text: 'A/C blows warm air after ten minutes of driving', matches: true },
        { text: 'Engine cooling fan runs after switch off', matches: false },
      ],
    },
    {
      id: 'interior-rattle-1',
      concept: 'INTERIOR_RATTLE',
      pattern: String.raw`\b(rattl\w+|buzz\w*|creak\w*|squeak\w*|tick(s|ing)?)\b`,
      requiredContext: String.raw`\b(dash\w*|trim|panel\w*|door\w*|seat\w*|console|pillar|headliner|interior|glove ?box|parcel shelf|sunroof)\b`,
      exclusions: [],
      owner: 'quality-engineering',
      rationale: 'Noise from interior trim. Brake and suspension noises are separate concepts.',
      examples: [
        { text: 'Rattle from the dashboard on rough roads', matches: true },
        { text: 'Brakes squeak when reversing first thing in the morning', matches: false },
      ],
    },
    {
      id: 'window-fault-1',
      concept: 'WINDOW_INOPERATIVE',
      pattern: String.raw`\b(${NOT} (close|open|go up|go down|move|roll (up|down)|wind (up|down))|stuck|inoperative|stops? (half ?way|midway|part ?way)|drop(s|ped)? (down|into)|fell (down|into)|off (its|the) (track|runner))\b`,
      requiredContext: String.raw`\b(window\w*|regulator|sunroof)\b`,
      exclusions: [],
      nearbyExclusions: [String.raw`\bwiper\w*\b`],
      owner: 'quality-engineering',
      rationale: 'Window or sunroof glass does not move as commanded.',
      examples: [
        { text: 'Driver window wont close fully and drops into the door', matches: true },
        { text: 'Window sticker missing from delivery pack', matches: false },
      ],
    },
    {
      id: 'door-latch-1',
      concept: 'DOOR_LATCH_FAULT',
      pattern: String.raw`\b(${NOT} (lock|unlock|latch|open|close|shut|stay (closed|shut))|not (lock|latch)\w*|unlatch\w*|pop(s|ped)? open|open(s|ed)? (by itself|on its own|while driving)|fl(ies|ew) open|stuck (shut|closed))\b`,
      requiredContext: String.raw`\b(door\w*|latch\w*|lock\w*|tailgate|liftgate|hatch|boot|trunk|hood|bonnet)\b`,
      exclusions: [],
      nearbyExclusions: [String.raw`\b(window\w*|sunroof|regulator)\b`],
      owner: 'quality-engineering',
      rationale: 'Door, tailgate or bonnet does not latch, lock or open. Window faults are excluded near the phrase.',
      examples: [
        { text: 'Rear door will not latch in cold weather', matches: true },
        { text: 'Door mirror glass cracked', matches: false },
        { text: 'Driver window wont close fully and drops into the door', matches: false },
      ],
    },
    {
      id: 'charging-fault-1',
      concept: 'CHARGING_FAULT',
      pattern: String.raw`\b(stop(s|ped)? charging|charging (stops?|stopped|interrupt\w+|fail\w*|fault\w*|error\w*|abort\w*)|${NOT} charge|charge (fault|error|interrupt\w+)|not charging|charging session (ends|ended|abort\w+))\b`,
      requiredContext: null,
      exclusions: [],
      owner: 'quality-engineering',
      rationale: 'Charging does not start or stops early. The phrase itself names charging, so no extra context is needed.',
      examples: [
        { text: 'Charging stops after a few minutes at public rapid chargers', matches: true },
        { text: 'Fast charging speed as expected', matches: false },
      ],
    },
    {
      id: 'warning-lamp-1',
      concept: 'WARNING_LAMP_ON',
      pattern: String.raw`\b(comes? on|came on|stays? on|stayed on|is on|illuminat\w+|lit up|lights up|flash(es|ed|ing)|appear(s|ed)?|displayed)\b`,
      requiredContext: String.raw`\b(warning (light|lamp|message|indicator|sign)s?|check engine|abs (light|lamp|warning)|airbag (light|lamp|warning)|malfunction indicator|engine management light|mil|fault message|dash\w* lights?)\b`,
      exclusions: [],
      owner: 'quality-engineering',
      rationale: 'A warning lamp or message is reported as showing.',
      examples: [
        { text: 'Check engine light comes on intermittently then clears', matches: true },
        { text: 'Interior light switch feels loose', matches: false },
      ],
    },
    {
      id: 'false-activation-1',
      concept: 'FALSE_ACTIVATION',
      pattern: String.raw`\b(false (alarm\w*|alert\w*|warning\w*|activation\w*|trigger\w*|detection\w*)|phantom brak\w+|brak(es|ed|ing) (by itself|on its own|for no reason|unexpectedly|without warning|with no obstacle)|(activat\w+|engag\w+|appl(y|ies|ied)) (for no reason|unexpectedly|without (cause|reason|warning)|with no (obstacle|vehicle))|unintended (brak\w+|activation))\b`,
      requiredContext: null,
      exclusions: [],
      owner: 'quality-engineering',
      rationale: 'A driver-assistance function acts or warns with nothing there.',
      examples: [
        { text: 'Automatic emergency braking activated for no reason on an empty road', matches: true },
        { text: 'Parking sensors work as described in the handbook', matches: false },
      ],
    },
    {
      id: 'false-activation-2',
      concept: 'FALSE_ACTIVATION',
      pattern: String.raw`\b((no (one|cars?|vehicles?|objects?|obstacles?|traffic)|nothing|nobody) (was |were |is |visible |there )?(in front|ahead|near\w*|around|in close proximity|in the way)|(brak\w+|stopp\w+|slam\w*) (by itself|on its own|independently))\b`,
      requiredContext: String.raw`\b(brak\w+|breaks?|collision|cmbs|aeb|emergency|mitigation|sensor\w*|slam\w*)\b`,
      exclusions: [],
      owner: 'quality-engineering',
      rationale: 'The way drivers usually describe it: the car braked and there was nothing in front.',
      examples: [
        { text: 'The car braked hard on the motorway with nothing in front of me', matches: true },
        { text: 'There was nothing in the glovebox', matches: false },
      ],
    },
    {
      id: 'wiper-fault-1',
      concept: 'WIPER_FAULT',
      pattern: String.raw`\b(stop(s|ped)? (working|moving)|quit working|inoperative|not work\w*|${NOT} (work|move|park)|stuck|streak\w*|smear\w*|judder\w*|chatter\w*|stop(s|ped)? mid)\b`,
      requiredContext: String.raw`\b(wiper\w*)\b`,
      exclusions: [],
      owner: 'quality-engineering',
      rationale: 'Wipers do not work or do not clear the glass.',
      examples: [
        { text: 'Wipers judder and smear across the windscreen', matches: true },
        { text: 'Wiper stalk replaced at service', matches: false },
      ],
    },
    {
      id: 'suspension-noise-1',
      concept: 'SUSPENSION_NOISE',
      pattern: String.raw`\b(clunk\w*|knock\w*|creak\w*|squeak\w*|rattl\w+|bang(s|ed|ing)?|thud\w*)\b`,
      requiredContext: String.raw`\b(suspension|strut\w*|shock\w*|damper\w*|control arm\w*|sway bar|anti roll bar|bush\w*|ball joint\w*|over bumps|speed bumps?)\b`,
      exclusions: [],
      owner: 'quality-engineering',
      rationale: 'Noise located at the suspension.',
      examples: [
        { text: 'Knocking from the front suspension over speed bumps', matches: true },
        { text: 'Clunking noise from the steering column when turning', matches: false },
      ],
    },
    {
      id: 'smoke-burning-1',
      concept: 'SMOKE_OR_BURNING_SMELL',
      pattern: String.raw`\b(burn\w* smell|smell of burn\w+|burnt smell|smell\w* (like |of )?(burn\w+|smoke|melting)|smok(e|es|ed|ing)|melt(s|ed|ing))\b`,
      requiredContext: null,
      exclusions: [],
      owner: 'quality-engineering',
      rationale: 'Smoke, melting or a burning smell is reported. A symptom only; never a statement about fire risk or cause.',
      examples: [
        { text: 'Burning smell from the footwell and light smoke from the fuse box', matches: true },
        { text: 'Exhaust tailpipe finish discoloured', matches: false },
      ],
    },
    {
      id: 'fuel-smell-1',
      concept: 'FUEL_SMELL',
      pattern: String.raw`\b(smell\w*|odou?r\w*|fumes?)\b`,
      requiredContext: String.raw`\b(fuel|petrol|gasoline|diesel|gas)\b`,
      exclusions: [],
      owner: 'quality-engineering',
      rationale: 'Fuel smell or fumes reported.',
      examples: [
        { text: 'Strong smell of petrol inside the cabin after refuelling', matches: true },
        { text: 'Fuel gauge reads correctly', matches: false },
      ],
    },
    {
      id: 'lighting-fault-1',
      concept: 'EXTERIOR_LIGHT_FAULT',
      pattern: String.raw`\b(flicker\w*|dim\w*|burn(s|ed|t)? out|goes out|went out|stop(s|ped)? working|not work\w*|inoperative|fail(s|ed|ing|ure)?|cuts? out)\b`,
      requiredContext: String.raw`\b(headlight\w*|headlamp\w*|tail ?light\w*|tail ?lamp\w*|drl\w*|bulb\w*|low beam\w*|high beam\w*|dipped beam|main beam|turn signal\w*|brake light\w*)\b`,
      exclusions: [],
      owner: 'quality-engineering',
      rationale: 'Exterior lamp flickers, dims or stops working.',
      examples: [
        { text: 'Left headlamp flickers at idle and goes out over bumps', matches: true },
        { text: 'Headlamp washer cap missing', matches: false },
      ],
    },
    {
      id: 'unintended-accel-1',
      concept: 'UNINTENDED_ACCELERATION',
      pattern: String.raw`\b(unintended acceleration|accelerat\w+ (by itself|on its own|unexpectedly|without (input|warning))|surg(e|es|ed|ing)|lurch(es|ed|ing)? forward|rev(s|ved|ving)? (up )?(by itself|on its own))\b`,
      requiredContext: String.raw`\b(engine|vehicle|car|truck|throttle|accelerat\w+|pedal|rpm|speed)\b`,
      exclusions: [],
      owner: 'quality-engineering',
      rationale: 'Vehicle speeds up or surges without driver input. A reported symptom only.',
      examples: [
        { text: 'Vehicle surges forward when pulling away from a stop', matches: true },
        { text: 'Voltage surge protector fitted', matches: false },
      ],
    },
    {
      id: 'engine-rough-1',
      concept: 'ENGINE_ROUGH_RUNNING',
      pattern: String.raw`\b(misfir\w+|rough idl\w+|runs? rough\w*|running rough\w*|idles? rough\w*|hesitat\w+|stutter\w*|sputter\w*)\b`,
      requiredContext: String.raw`\b(engine|idle|idling|accelerat\w+|cylinder\w*|throttle|rpm)\b`,
      exclusions: [],
      owner: 'quality-engineering',
      rationale: 'Engine misfires, hesitates or runs unevenly.',
      examples: [
        { text: 'Engine misfires and runs rough on cold start', matches: true },
        { text: 'Rough road surface caused tyre wear', matches: false },
      ],
    },
    {
      id: 'engine-overheat-1',
      concept: 'ENGINE_OVERHEAT',
      pattern: String.raw`\b(overheat\w*|over heat\w*|running hot|runs hot|temperature (gauge |warning )?(in the red|high|rising|climbs|climbing))\b`,
      requiredContext: String.raw`\b(engine|coolant|radiator|temperature gauge)\b`,
      exclusions: [],
      owner: 'quality-engineering',
      rationale: 'Engine temperature too high. Separate from an electronic module running hot.',
      examples: [
        { text: 'Engine overheats in slow traffic, coolant temperature in the red', matches: true },
        { text: 'Control unit gets hot after 20 minutes', matches: false },
      ],
    },
  ],
};

const regexCache = new Map<string, RegExp>();
const rx = (source: string, flags = ''): RegExp => {
  const key = `${flags}/${source}`;
  let r = regexCache.get(key);
  if (!r) {
    r = new RegExp(source, flags);
    regexCache.set(key, r);
  }
  return r;
};

/** The matched phrase with up to `words` words on each side, from the normalised text. */
function nearby(norm: string, index: number, length: number, words: number): string {
  const before = norm.slice(0, index).trim().split(' ').slice(-words).join(' ');
  const after = norm.slice(index + length).trim().split(' ').slice(0, words).join(' ');
  return `${before} ${norm.slice(index, index + length)} ${after}`.trim();
}

/**
 * First occurrence of an entry's phrase that has its required context nearby and is not a look-alike.
 * `wantNegated` selects between an asserted symptom (false) and one the text sets aside (true).
 */
function firstMatch(entry: DictionaryEntry, norm: string, windowWords: number, wantNegated: boolean): string | null {
  if (entry.exclusions.some((e) => rx(e).test(norm))) return null;
  const pattern = rx(entry.pattern, 'g');
  pattern.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = pattern.exec(norm)) !== null) {
    if (m[0].length === 0) {
      pattern.lastIndex++;
      continue;
    }
    const around = nearby(norm, m.index, m[0].length, windowWords);
    const contextOk = !entry.requiredContext || rx(entry.requiredContext).test(around);
    const lookAlike = (entry.nearbyExclusions ?? []).some((e) => rx(e).test(around));
    if (!contextOk || lookAlike || isHypothetical(norm, m.index)) continue;
    if (isNegated(norm, m.index, m[0].length) === wantNegated) return m[0];
  }
  return null;
}

/**
 * Extract canonical symptom concepts from a complaint.
 * Returns each matched concept once, with the phrase that triggered it.
 */
export function extractConcepts(text: string, dictionary: SymptomDictionary = STARTER_DICTIONARY): ConceptMatch[] {
  const norm = normalizeText(text);
  const windowWords = dictionary.contextWindowWords ?? DEFAULT_CONTEXT_WINDOW_WORDS;
  const found = new Map<string, ConceptMatch>();
  for (const entry of dictionary.entries) {
    if (found.has(entry.concept)) continue;
    const phrase = firstMatch(entry, norm, windowWords, false);
    if (phrase !== null) found.set(entry.concept, { concept: entry.concept, matchedPhrase: phrase, entryId: entry.id });
  }
  return [...found.values()];
}

/**
 * Concepts the text explicitly negates or sets aside, for example
 * "no loss of assist observed" or "unrelated to assist interruption".
 */
export function negatedConcepts(text: string, dictionary: SymptomDictionary = STARTER_DICTIONARY): string[] {
  const norm = normalizeText(text);
  const windowWords = dictionary.contextWindowWords ?? DEFAULT_CONTEXT_WINDOW_WORDS;
  const found = new Set<string>();
  for (const entry of dictionary.entries) {
    if (found.has(entry.concept)) continue;
    if (firstMatch(entry, norm, windowWords, true) !== null) found.add(entry.concept);
  }
  return [...found];
}

/** True when the text negates a symptom that the dictionary would otherwise match. */
export function hasNegatedSymptom(text: string, dictionary: SymptomDictionary = STARTER_DICTIONARY): boolean {
  return negatedConcepts(text, dictionary).length > 0;
}

/**
 * Validate a dictionary against its own examples and reject over-broad entries.
 * Returns a list of problems; empty means the dictionary is acceptable.
 */
export function validateDictionary(dictionary: SymptomDictionary): string[] {
  const problems: string[] = [];
  const ids = new Set<string>();
  for (const entry of dictionary.entries) {
    if (ids.has(entry.id)) problems.push(`${entry.id}: duplicate entry id`);
    ids.add(entry.id);
    if (!entry.rationale.trim()) problems.push(`${entry.id}: missing rationale`);
    if (!entry.owner.trim()) problems.push(`${entry.id}: missing owner`);
    if (entry.examples.length === 0) problems.push(`${entry.id}: needs at least one test example`);
    try {
      new RegExp(entry.pattern);
      if (entry.requiredContext) new RegExp(entry.requiredContext);
      entry.exclusions.forEach((e) => new RegExp(e));
      (entry.nearbyExclusions ?? []).forEach((e) => new RegExp(e));
    } catch {
      problems.push(`${entry.id}: invalid regular expression`);
      continue;
    }
    // Broad-mapping guard: generic phrases must not map without required context.
    if (!entry.requiredContext) {
      for (const generic of ['loss of', 'problem', 'issue', 'not working', 'failure', 'noise']) {
        if (new RegExp(`^(?:${entry.pattern})$`).test(generic)) {
          problems.push(`${entry.id}: maps the generic phrase "${generic}" without required context`);
        }
      }
    }
    const single: SymptomDictionary = { version: dictionary.version, contextWindowWords: dictionary.contextWindowWords, entries: [entry] };
    for (const ex of entry.examples) {
      const got = extractConcepts(ex.text, single).some((c) => c.concept === entry.concept);
      if (got !== ex.matches) {
        problems.push(`${entry.id}: example "${ex.text}" expected ${ex.matches ? 'a match' : 'no match'}`);
      }
    }
  }
  return problems;
}
