/**
 * GENERATED from datasets/demo/history.json - do not edit by hand.
 * Synthetic prior engineering history for the demo workspace. Every item is invented.
 */
export const DEMO_HISTORY = {
  "_about": "Synthetic prior engineering history for the FieldSignal demo workspace. Every item is invented. Loaded only by the explicit 'Load demo workspace' action and removed by 'Remove demo data'. See docs/10_DEMO_DATA_POLICY.md.",
  "version": "demo-history-0.3.0",
  "titlePrefix": "SYNTHETIC DEMO — NOT REAL CUSTOMER HISTORY",
  "label": "fieldsignal-demo",
  "banner": "Synthetic demonstration content. Not a real investigation by any manufacturer or supplier.",
  "jiraIssues": [
    {
      "ref": "hist-eps-dropout",
      "role": "clear_match",
      "issueType": "Investigation",
      "summary": "EPS intermittent assist loss at low vehicle speed — Platform-A",
      "components": [
        "Electric steering assist"
      ],
      "labels": [
        "fieldsignal-demo",
        "eps",
        "platform-a"
      ],
      "status": "Done",
      "closedOn": "2026-08-20",
      "description": "Field returns show intermittent loss of electric power steering assist during low-speed manoeuvres (parking, full lock). Assist recovers without intervention; no DTC stored in most cases. Affected part: torque sensor EPS-TS-0411. Bench analysis of returned units reproduced short torque-sensor signal dropouts under vibration. Containment and corrective action are documented in the linked 8D page. Associated with connector lot range under review; association only, not a confirmed cause for other platforms."
    },
    {
      "ref": "hist-eps-heavy",
      "role": "hard_negative_same_component",
      "issueType": "Investigation",
      "summary": "Constant high steering effort when cold — Platform-A",
      "components": [
        "Electric steering assist"
      ],
      "labels": [
        "fieldsignal-demo",
        "eps",
        "platform-a"
      ],
      "status": "Done",
      "closedOn": "2026-06-12",
      "description": "Customers report heavy steering at all speeds during cold starts. Effort is constantly high rather than intermittent. Investigation traced increased rack friction to grease viscosity at low temperature. Unrelated to assist interruption events."
    },
    {
      "ref": "hist-brake-squeal",
      "role": "unrelated_component",
      "issueType": "Investigation",
      "summary": "Front brake squeal at low speed in damp conditions — Platform-B",
      "components": [
        "Front brake caliper"
      ],
      "labels": [
        "fieldsignal-demo",
        "brakes",
        "platform-b"
      ],
      "status": "Done",
      "closedOn": "2026-07-03",
      "description": "Low-speed brake squeal reported on Platform-B after overnight parking in damp weather. Pad shim revision evaluated. No safety effect identified by the investigating team."
    },
    {
      "ref": "hist-bcm-thermal",
      "role": "related_other_signal",
      "issueType": "Investigation",
      "summary": "Battery control module over-temperature after rapid charge — Platform-C",
      "components": [
        "Battery control module"
      ],
      "labels": [
        "fieldsignal-demo",
        "thermal",
        "platform-c"
      ],
      "status": "In Progress",
      "description": "Over-temperature warnings logged after rapid charging followed by sustained motorway driving. Thermal event threshold and fan control calibration under review."
    }
  ],
  "confluencePages": [
    {
      "ref": "page-8d-eps",
      "role": "engineering_language_match",
      "documentType": "8D",
      "labels": [
        "fieldsignal-demo",
        "8d"
      ],
      "title": "8D Report — EPS torque sensor signal dropout",
      "linkedIssueRef": "hist-eps-dropout",
      "body": "D2 Problem description: Intermittent EPS assist loss at low vehicle speed, typically during parking manoeuvres or at full lock. Assist is restored without driver action. D3 Containment: Sorting of suspect connector lots at the plant. D4 Root cause (for the affected lots only): fretting corrosion at the torque sensor connector causing momentary signal dropout under vibration. D5 Corrective action: connector plating specification change and revised crimp inspection. D7 Prevention: added vibration step to end-of-line test. This report applies to the lots listed and must not be assumed to explain other occurrences."
    },
    {
      "ref": "page-fmea-eps",
      "role": "related_knowledge",
      "documentType": "FMEA",
      "labels": [
        "fieldsignal-demo",
        "fmea"
      ],
      "title": "DFMEA extract — Electric power steering assist",
      "linkedIssueRef": null,
      "body": "Function: provide steering assist torque. Failure mode: loss of assist (intermittent). Potential effects: increased steering effort at low speed. Potential causes listed for analysis: torque sensor signal interruption, supply voltage dip, motor phase connection, thermal derating. Current controls: end-of-line functional test, connector pull test."
    },
    {
      "ref": "page-cp-brake",
      "role": "unrelated_component",
      "documentType": "CONTROL_PLAN",
      "labels": [
        "fieldsignal-demo",
        "control-plan"
      ],
      "title": "Control plan — Front brake caliper assembly",
      "linkedIssueRef": null,
      "body": "Process step: pad and shim installation. Characteristic: shim seating. Method: visual and gauge check each shift. Reaction plan: quarantine and re-inspect the batch."
    }
  ]
} as const;
