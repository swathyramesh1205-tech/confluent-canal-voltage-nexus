// Level definitions for Confluent Canal: Voltage Nexus

export const LEVELS = [
  {
    id: 1,
    code: 'L1',
    name: 'Canal Initiation',
    difficulty: 'Tutorial',
    description:
      'Learn the confluent-canal potentiometer. Split 100V cleanly between Motor A and Motor B.',
    topology: 'single',
    inputVoltage: 100,
    inputSurge: { amplitude: 0, period: 10 },
    timeLimit: 0, // No failure timer in tutorial
    holdRequired: 3.0,
    allowGameOver: false,
    emp: {
      enabled: false,
      interval: 0,
      warningDuration: 0,
      lockDuration: 0
    },
    floodgates: [],
    targets: {
      motorA: { min: 55, max: 65, overcharge: 85, undervolt: 20 },
      motorB: { min: 35, max: 45, overcharge: 85, undervolt: 20 },
      nodes: {}
    },
    potentiometers: [
      {
        id: 'P1',
        label: 'Main Intake Potentiometer',
        shortLabel: 'P1',
        x: 430,
        y: 375,
        width: 240,
        value: 30,
        min: 0,
        max: 100
      }
    ],
    switches: [],
    nodes: [
      { id: 'SRC', label: 'Intake Reservoir', x: 145, y: 375, type: 'source' },
      { id: 'J1', label: 'Primary Confluence', x: 640, y: 375, type: 'junction' }
    ],
    starThresholds: [1000, 2200, 3000],
    parTime: 20,
    tutorialSteps: [
      'Step 1: Drag the P1 potentiometer wiper right (or press D / →) to shift voltage toward Motor A.',
      'Step 2: Balance Motor A (55–65V) and Motor B (35–45V) simultaneously.',
      'Step 3: Hold both motors inside their green target zones until Nexus Lock reaches 100%!'
    ]
  },
  {
    id: 2,
    code: 'L2',
    name: 'EMP Disruption',
    difficulty: 'Moderate',
    description:
      'Periodic EMP pulses lock your most recently used control. Compensate with secondary conduits.',
    topology: 'dual_parallel',
    inputVoltage: 120,
    inputSurge: { amplitude: 5, period: 14 },
    timeLimit: 95,
    holdRequired: 5.5,
    allowGameOver: true,
    emp: {
      enabled: true,
      interval: 10,
      warningDuration: 3.0,
      lockDuration: 5.5
    },
    floodgates: [],
    targets: {
      motorA: { min: 65, max: 77, overcharge: 94, undervolt: 25 },
      motorB: { min: 43, max: 55, overcharge: 94, undervolt: 25 },
      nodes: {}
    },
    potentiometers: [
      {
        id: 'P1',
        label: 'Primary Aqueduct Splitter (80V)',
        shortLabel: 'P1',
        x: 420,
        y: 255,
        width: 220,
        value: 45,
        min: 10,
        max: 90
      },
      {
        id: 'P2',
        label: 'Auxiliary Trim Splitter (40V)',
        shortLabel: 'P2',
        x: 420,
        y: 495,
        width: 220,
        value: 40,
        min: 0,
        max: 100
      }
    ],
    switches: [
      {
        id: 'S1',
        label: 'Phase Shunt',
        x: 740,
        y: 375,
        modes: ['BALANCED', 'SHIFT +8V A', 'SHIFT +8V B'],
        modeIndex: 0
      }
    ],
    nodes: [
      { id: 'SRC', label: 'Dual Intake', x: 140, y: 375, type: 'source' },
      { id: 'NORTH', label: 'Primary Bus', x: 420, y: 175, type: 'bus' },
      { id: 'SOUTH', label: 'Aux Bus', x: 420, y: 575, type: 'bus' }
    ],
    starThresholds: [1400, 2600, 3400],
    parTime: 40,
    tutorialSteps: [
      'EMP pulses lock the LAST control you touched. Use P2 or S1 whenever P1 is locked!'
    ]
  },
  {
    id: 3,
    code: 'L3',
    name: 'Braided Aqueduct',
    difficulty: 'Hard',
    description:
      'Regulate three interconnected canal nodes simultaneously while balancing twin motor outputs.',
    topology: 'braided_3node',
    inputVoltage: 150,
    inputSurge: { amplitude: 0, period: 12 },
    timeLimit: 115,
    holdRequired: 6.0,
    allowGameOver: true,
    emp: {
      enabled: true,
      interval: 12,
      warningDuration: 3.0,
      lockDuration: 5.0
    },
    floodgates: [],
    targets: {
      motorA: { min: 72, max: 86, overcharge: 106, undervolt: 28 },
      motorB: { min: 64, max: 78, overcharge: 106, undervolt: 28 },
      nodes: {
        ALPHA: { min: 65, max: 95, label: 'Node Alpha' },
        BETA: { min: 30, max: 56, label: 'Node Beta' },
        GAMMA: { min: 55, max: 85, label: 'Node Gamma' }
      }
    },
    potentiometers: [
      {
        id: 'P1',
        label: 'Intake Divider',
        shortLabel: 'P1',
        x: 290,
        y: 375,
        width: 170,
        value: 50,
        min: 15,
        max: 85
      },
      {
        id: 'P2',
        label: 'Alpha Channel Splitter',
        shortLabel: 'P2',
        x: 635,
        y: 205,
        width: 168,
        value: 50,
        min: 10,
        max: 90
      },
      {
        id: 'P3',
        label: 'Gamma Channel Splitter',
        shortLabel: 'P3',
        x: 635,
        y: 545,
        width: 168,
        value: 50,
        min: 10,
        max: 90
      }
    ],
    switches: [
      {
        id: 'S1',
        label: 'Beta Confluence Router',
        x: 760,
        y: 375,
        modes: ['50 / 50', '70A / 30B', '30A / 70B'],
        modeIndex: 0
      },
      {
        id: 'S2',
        label: 'Lateral Equalizer',
        x: 455,
        y: 375,
        modes: ['NEUTRAL', 'ALPHA +6V', 'GAMMA +6V'],
        modeIndex: 0
      }
    ],
    nodes: [
      { id: 'ALPHA', label: 'Node Alpha', x: 465, y: 205, type: 'node' },
      { id: 'BETA', label: 'Node Beta', x: 635, y: 375, type: 'node' },
      { id: 'GAMMA', label: 'Node Gamma', x: 465, y: 545, type: 'node' }
    ],
    starThresholds: [1700, 3000, 3900],
    parTime: 50,
    tutorialSteps: [
      'Click any node (Alpha, Beta, Gamma) to inspect its voltage target. All 3 nodes + both motors must be in range!'
    ]
  },
  {
    id: 4,
    code: 'L4',
    name: 'Silted Floodgate',
    difficulty: 'Very Hard',
    description:
      'Silt warnings close canal floodgates dynamically. Flip bypass switches or reroute voltage fast.',
    topology: 'braided_3node',
    inputVoltage: 150,
    inputSurge: { amplitude: 6, period: 16 },
    timeLimit: 125,
    holdRequired: 7.0,
    allowGameOver: true,
    emp: {
      enabled: true,
      interval: 8.5,
      warningDuration: 2.8,
      lockDuration: 5.0
    },
    floodgates: [
      {
        id: 'FG_NORTH',
        label: 'North Gate',
        x: 875,
        y: 205,
        route: 'alphaDirect',
        bypassSwitchId: 'S1',
        cycleOffset: 2.0,
        openDuration: 11.0,
        warningDuration: 3.5,
        closedDuration: 7.5
      },
      {
        id: 'FG_SOUTH',
        label: 'South Gate',
        x: 875,
        y: 545,
        route: 'gammaDirect',
        bypassSwitchId: 'S2',
        cycleOffset: 13.0,
        openDuration: 11.0,
        warningDuration: 3.5,
        closedDuration: 7.5
      }
    ],
    targets: {
      motorA: { min: 74, max: 89, overcharge: 108, undervolt: 28 },
      motorB: { min: 61, max: 76, overcharge: 108, undervolt: 28 },
      nodes: {
        ALPHA: { min: 60, max: 98, label: 'Node Alpha' },
        BETA: { min: 25, max: 62, label: 'Node Beta' },
        GAMMA: { min: 52, max: 90, label: 'Node Gamma' }
      }
    },
    potentiometers: [
      {
        id: 'P1',
        label: 'Intake Divider',
        shortLabel: 'P1',
        x: 285,
        y: 375,
        width: 165,
        value: 52,
        min: 15,
        max: 85
      },
      {
        id: 'P2',
        label: 'Alpha Channel Splitter',
        shortLabel: 'P2',
        x: 635,
        y: 205,
        width: 168,
        value: 60,
        min: 10,
        max: 90
      },
      {
        id: 'P3',
        label: 'Gamma Channel Splitter',
        shortLabel: 'P3',
        x: 635,
        y: 545,
        width: 168,
        value: 40,
        min: 10,
        max: 90
      }
    ],
    switches: [
      {
        id: 'S1',
        label: 'North Bypass Gate',
        x: 815,
        y: 270,
        modes: ['MAIN CANAL', 'BYPASS ROUTE'],
        modeIndex: 0
      },
      {
        id: 'S2',
        label: 'South Bypass Gate',
        x: 815,
        y: 480,
        modes: ['MAIN CANAL', 'BYPASS ROUTE'],
        modeIndex: 0
      }
    ],
    nodes: [
      { id: 'ALPHA', label: 'Node Alpha', x: 465, y: 205, type: 'node' },
      { id: 'BETA', label: 'Node Beta', x: 635, y: 375, type: 'node' },
      { id: 'GAMMA', label: 'Node Gamma', x: 465, y: 545, type: 'node' }
    ],
    starThresholds: [2000, 3300, 4300],
    parTime: 58,
    tutorialSteps: [
      'When a floodgate flashes SILT WARNING, engage its Bypass Switch or divert flow through Node Beta!'
    ]
  },
  {
    id: 5,
    code: 'L5',
    name: 'Voltage Nexus',
    difficulty: 'Expert',
    description:
      'Final Nexus challenge: 4 potentiometers, surging input voltage, frequent EMPs, and 3 silted floodgates.',
    topology: 'nexus_4node',
    inputVoltage: 160,
    inputSurge: { amplitude: 10, period: 11 },
    timeLimit: 135,
    holdRequired: 8.0,
    allowGameOver: true,
    emp: {
      enabled: true,
      interval: 7.5,
      warningDuration: 2.5,
      lockDuration: 5.5
    },
    floodgates: [
      {
        id: 'FG_NORTH',
        label: 'North Gate',
        x: 875,
        y: 205,
        route: 'alphaDirect',
        bypassSwitchId: 'S1',
        cycleOffset: 1.5,
        openDuration: 12.0,
        warningDuration: 3.5,
        closedDuration: 6.5
      },
      {
        id: 'FG_CENTER',
        label: 'Confluence Gate',
        x: 875,
        y: 375,
        route: 'betaOut',
        bypassSwitchId: 'S2',
        cycleOffset: 9.0,
        openDuration: 12.0,
        warningDuration: 3.5,
        closedDuration: 6.5
      },
      {
        id: 'FG_SOUTH',
        label: 'South Gate',
        x: 875,
        y: 545,
        route: 'gammaDirect',
        bypassSwitchId: 'S3',
        cycleOffset: 16.5,
        openDuration: 12.0,
        warningDuration: 3.5,
        closedDuration: 6.5
      }
    ],
    targets: {
      motorA: { min: 80, max: 98, overcharge: 118, undervolt: 30 },
      motorB: { min: 62, max: 80, overcharge: 118, undervolt: 30 },
      nodes: {
        ALPHA: { min: 68, max: 108, label: 'Node Alpha' },
        BETA: { min: 30, max: 66, label: 'Node Beta' },
        GAMMA: { min: 52, max: 92, label: 'Node Gamma' }
      }
    },
    potentiometers: [
      {
        id: 'P1',
        label: 'Intake Divider',
        shortLabel: 'P1',
        x: 275,
        y: 375,
        width: 160,
        value: 55,
        min: 15,
        max: 85
      },
      {
        id: 'P2',
        label: 'Alpha Channel Splitter',
        shortLabel: 'P2',
        x: 620,
        y: 205,
        width: 164,
        value: 62,
        min: 10,
        max: 90
      },
      {
        id: 'P3',
        label: 'Gamma Channel Splitter',
        shortLabel: 'P3',
        x: 620,
        y: 545,
        width: 164,
        value: 38,
        min: 10,
        max: 90
      },
      {
        id: 'P4',
        label: 'Beta Nexus Potentiometer',
        shortLabel: 'P4',
        x: 705,
        y: 375,
        width: 150,
        value: 50,
        min: 0,
        max: 100
      }
    ],
    switches: [
      {
        id: 'S1',
        label: 'North Bypass',
        x: 825,
        y: 270,
        modes: ['DIRECT', 'BYPASS'],
        modeIndex: 0
      },
      {
        id: 'S2',
        label: 'Center Bypass',
        x: 825,
        y: 445,
        modes: ['DIRECT', 'BYPASS'],
        modeIndex: 0
      },
      {
        id: 'S3',
        label: 'South Bypass',
        x: 825,
        y: 615,
        modes: ['DIRECT', 'BYPASS'],
        modeIndex: 0
      }
    ],
    nodes: [
      { id: 'ALPHA', label: 'Node Alpha', x: 445, y: 205, type: 'node' },
      { id: 'BETA', label: 'Node Beta', x: 550, y: 375, type: 'node' },
      { id: 'GAMMA', label: 'Node Gamma', x: 445, y: 545, type: 'node' }
    ],
    starThresholds: [2400, 3800, 5000],
    parTime: 65,
    tutorialSteps: [
      'Master the Nexus: balance surging input voltage with P1–P4 and toggle S1–S3 to bypass silted floodgates!'
    ]
  }
];

export function getLevelById(id) {
  return LEVELS.find((l) => l.id === id) || LEVELS[0];
}
