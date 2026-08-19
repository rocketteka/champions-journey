import * as Blockly from 'blockly';
import 'blockly/blocks';
import { javascriptGenerator } from 'blockly/javascript';
import { registerSteeringField } from './field-steering';

/** Hub ports. Two of them drive the base, the rest run attachments. */
export const PORTS = ['A', 'B', 'C', 'D', 'E', 'F'] as const;

const PORT_OPTIONS: Array<[string, string]> = PORTS.map((p) => [p, p]);

const UNIT_OPTIONS: Array<[string, string]> = [
  ['обороты', 'rot'],
  ['см', 'cm'],
  ['градусы', 'deg'],
];

const MOTOR_UNIT_OPTIONS: Array<[string, string]> = [
  ['обороты', 'rot'],
  ['градусы', 'deg'],
  ['секунды', 'sec'],
];

/**
 * Icon-only like in the SPIKE App. Worded options would also collide with
 * Blockly's dropdown trimming, which pulls a shared word out of the field.
 */
const SPIN_OPTIONS: Array<[string, string]> = [
  ['↻', 'cw'],
  ['↺', 'ccw'],
];

/**
 * Motion blocks, one copy each — same split as the SPIKE App: the arrow block
 * only goes straight, every turn is made with the steering dial block.
 */
export function motionFlyoutContents(): Blockly.utils.toolbox.ToolboxItemInfo[] {
  return [
    { kind: 'block', type: 'spike_set_motors', fields: { LEFT: 'A', RIGHT: 'B' } },
    {
      kind: 'block',
      type: 'spike_move',
      fields: { DIR: 'fwd', AMOUNT: 2, UNIT: 'rot' },
    },
    {
      kind: 'block',
      type: 'spike_move_steer',
      fields: { STEER: 100, AMOUNT: 1, UNIT: 'rot' },
    },
    { kind: 'block', type: 'spike_speed', fields: { PCT: 50 } },
    { kind: 'block', type: 'spike_stop' },
  ];
}

/** Single-port motor blocks, as in the SPIKE App «Моторы» category. */
export function motorsFlyoutContents(): Blockly.utils.toolbox.ToolboxItemInfo[] {
  return [
    {
      kind: 'block',
      type: 'spike_motor_run',
      fields: { PORT: 'A', SPIN: 'cw', AMOUNT: 1, UNIT: 'rot' },
    },
    { kind: 'block', type: 'spike_motor_start', fields: { PORT: 'A', SPIN: 'cw' } },
    { kind: 'block', type: 'spike_motor_stop', fields: { PORT: 'A' } },
    { kind: 'block', type: 'spike_motor_speed', fields: { PORT: 'A', PCT: 75 } },
  ];
}

export function eventsFlyoutContents(): Blockly.utils.toolbox.ToolboxItemInfo[] {
  return [{ kind: 'block', type: 'spike_start' }];
}

export function flyoutForCategory(id: string): Blockly.utils.toolbox.ToolboxDefinition {
  let contents = motionFlyoutContents();
  if (id === 'events') contents = eventsFlyoutContents();
  else if (id === 'motors') contents = motorsFlyoutContents();
  return { kind: 'flyoutToolbox', contents };
}

/**
 * SPIKE App style blocks (RU).
 * Student snaps under hat, edits rotations / turns — robot follows.
 */
export function registerSpikeBlocks(): void {
  registerSteeringField();

  for (const type of [
    'spike_start',
    'spike_set_motors',
    'spike_move',
    'spike_move_steer',
    'spike_speed',
    'spike_stop',
    'spike_motor_run',
    'spike_motor_start',
    'spike_motor_stop',
    'spike_motor_speed',
  ]) {
    delete Blockly.Blocks[type];
  }

  Blockly.Blocks['spike_start'] = {
    init() {
      this.jsonInit({
        type: 'spike_start',
        message0: 'когда запускается программа',
        nextStatement: null,
        style: 'spike_events',
        hat: 'cap',
        tooltip: 'Старт — прикрепи блоки снизу, как в Scratch',
      });
    },
  };

  Blockly.Blocks['spike_set_motors'] = {
    init(this: Blockly.Block) {
      this.jsonInit({
        type: 'spike_set_motors',
        message0: 'установить моторы движения %1 %2',
        args0: [
          { type: 'field_dropdown', name: 'LEFT', options: PORT_OPTIONS },
          { type: 'field_dropdown', name: 'RIGHT', options: PORT_OPTIONS },
        ],
        previousStatement: null,
        nextStatement: null,
        style: 'spike_motion',
        tooltip: 'Два порта шасси: сначала левый мотор, потом правый',
      });
      // A driving base needs two different ports, so picking a busy one swaps them.
      // The flag is shared by both validators: without it they keep handing the
      // value back to each other until the stack overflows.
      let swapping = false;
      const distinct = (own: string, other: string) => (value: string) => {
        if (swapping) return value;
        const otherField = this.getField(other);
        if (otherField && otherField.getValue() === value) {
          swapping = true;
          try {
            otherField.setValue(String(this.getFieldValue(own)));
          } finally {
            swapping = false;
          }
        }
        return value;
      };
      this.getField('LEFT')?.setValidator(distinct('LEFT', 'RIGHT'));
      this.getField('RIGHT')?.setValidator(distinct('RIGHT', 'LEFT'));
    },
  };

  Blockly.Blocks['spike_move'] = {
    init() {
      this.jsonInit({
        type: 'spike_move',
        message0: 'переместить %1 на %2 %3',
        args0: [
          {
            type: 'field_dropdown',
            name: 'DIR',
            options: [
              ['↑ вперёд', 'fwd'],
              ['↓ назад', 'back'],
            ],
          },
          {
            type: 'field_number',
            name: 'AMOUNT',
            value: 2,
            min: 0.1,
            max: 50,
            precision: 0.1,
          },
          { type: 'field_dropdown', name: 'UNIT', options: UNIT_OPTIONS },
        ],
        previousStatement: null,
        nextStatement: null,
        style: 'spike_motion',
        tooltip: 'Прямо вперёд или назад. Повороты — в блоке с рулём.',
      });
    },
  };

  // Steering variant of «переместить»: dial instead of the arrow dropdown.
  Blockly.Blocks['spike_move_steer'] = {
    init() {
      this.jsonInit({
        type: 'spike_move_steer',
        message0: 'переместить %1 на %2 %3',
        args0: [
          { type: 'field_steering', name: 'STEER', value: 100 },
          {
            type: 'field_number',
            name: 'AMOUNT',
            value: 1,
            min: 0.1,
            max: 50,
            precision: 0.1,
          },
          { type: 'field_dropdown', name: 'UNIT', options: UNIT_OPTIONS },
        ],
        previousStatement: null,
        nextStatement: null,
        style: 'spike_motion',
        tooltip: 'Кликни руль — тяни ручку. −100 влево, 0 прямо, 100 вправо.',
      });
    },
  };

  Blockly.Blocks['spike_speed'] = {
    init() {
      this.jsonInit({
        type: 'spike_speed',
        message0: 'установить скорость движения на %1 %%',
        args0: [
          {
            type: 'field_number',
            name: 'PCT',
            value: 50,
            min: 10,
            max: 100,
            precision: 5,
          },
        ],
        previousStatement: null,
        nextStatement: null,
        style: 'spike_motion',
        tooltip: 'Кликни число — скорость 10–100%',
      });
    },
  };

  Blockly.Blocks['spike_motor_run'] = {
    init() {
      this.jsonInit({
        type: 'spike_motor_run',
        message0: '%1 запустить %2 на %3 %4',
        args0: [
          { type: 'field_dropdown', name: 'PORT', options: PORT_OPTIONS },
          { type: 'field_dropdown', name: 'SPIN', options: SPIN_OPTIONS },
          {
            type: 'field_number',
            name: 'AMOUNT',
            value: 1,
            min: 0.1,
            max: 100,
            precision: 0.1,
          },
          { type: 'field_dropdown', name: 'UNIT', options: MOTOR_UNIT_OPTIONS },
        ],
        previousStatement: null,
        nextStatement: null,
        style: 'spike_motor',
        tooltip:
          '↻ по часовой, ↺ против. Ведущий порт крутит робота, остальные — насадку.',
      });
    },
  };

  Blockly.Blocks['spike_motor_start'] = {
    init() {
      this.jsonInit({
        type: 'spike_motor_start',
        message0: '%1 запустить %2',
        args0: [
          { type: 'field_dropdown', name: 'PORT', options: PORT_OPTIONS },
          { type: 'field_dropdown', name: 'SPIN', options: SPIN_OPTIONS },
        ],
        previousStatement: null,
        nextStatement: null,
        style: 'spike_motor',
        tooltip: '↻ по часовой, ↺ против. Крутится, пока не остановишь',
      });
    },
  };

  Blockly.Blocks['spike_motor_stop'] = {
    init() {
      this.jsonInit({
        type: 'spike_motor_stop',
        message0: '%1 остановить',
        args0: [{ type: 'field_dropdown', name: 'PORT', options: PORT_OPTIONS }],
        previousStatement: null,
        nextStatement: null,
        style: 'spike_motor',
        tooltip: 'Остановить один мотор',
      });
    },
  };

  Blockly.Blocks['spike_motor_speed'] = {
    init() {
      this.jsonInit({
        type: 'spike_motor_speed',
        message0: '%1 установить скорость %2 %%',
        args0: [
          { type: 'field_dropdown', name: 'PORT', options: PORT_OPTIONS },
          {
            type: 'field_number',
            name: 'PCT',
            value: 75,
            min: 10,
            max: 100,
            precision: 5,
          },
        ],
        previousStatement: null,
        nextStatement: null,
        style: 'spike_motor',
        tooltip: 'Скорость одного мотора 10–100%',
      });
    },
  };

  Blockly.Blocks['spike_stop'] = {
    init() {
      this.jsonInit({
        type: 'spike_stop',
        message0: 'остановить движение',
        previousStatement: null,
        nextStatement: null,
        style: 'spike_motion',
        tooltip: 'Остановить моторы',
      });
    },
  };

  javascriptGenerator.forBlock['spike_start'] = function () {
    return '';
  };

  javascriptGenerator.forBlock['spike_set_motors'] = function (block) {
    const left = block.getFieldValue('LEFT') || 'A';
    const right = block.getFieldValue('RIGHT') || 'B';
    return `spike_set_motors('${left}', '${right}');\n`;
  };

  javascriptGenerator.forBlock['spike_move'] = function (block) {
    const dir = block.getFieldValue('DIR') || 'fwd';
    const amount = Number(block.getFieldValue('AMOUNT'));
    const unit = block.getFieldValue('UNIT') || 'rot';
    const n = Number.isFinite(amount) && amount !== 0 ? amount : 1;
    return `spike_move('${dir}', ${n}, '${unit}');\n`;
  };

  javascriptGenerator.forBlock['spike_move_steer'] = function (block) {
    const steer = Number(block.getFieldValue('STEER'));
    const amount = Number(block.getFieldValue('AMOUNT'));
    const unit = block.getFieldValue('UNIT') || 'rot';
    const s = Number.isFinite(steer) ? steer : 0;
    const n = Number.isFinite(amount) && amount !== 0 ? amount : 1;
    return `spike_move_steer(${s}, ${n}, '${unit}');\n`;
  };

  javascriptGenerator.forBlock['spike_motor_run'] = function (block) {
    const port = block.getFieldValue('PORT') || 'A';
    const spin = block.getFieldValue('SPIN') === 'ccw' ? -1 : 1;
    const amount = Number(block.getFieldValue('AMOUNT'));
    const unit = block.getFieldValue('UNIT') || 'rot';
    const n = Number.isFinite(amount) && amount !== 0 ? amount : 1;
    return `spike_motor_run('${port}', ${spin}, ${n}, '${unit}');\n`;
  };

  javascriptGenerator.forBlock['spike_motor_start'] = function (block) {
    const port = block.getFieldValue('PORT') || 'A';
    const spin = block.getFieldValue('SPIN') === 'ccw' ? -1 : 1;
    return `spike_motor_start('${port}', ${spin});\n`;
  };

  javascriptGenerator.forBlock['spike_motor_stop'] = function (block) {
    return `spike_motor_stop('${block.getFieldValue('PORT') || 'A'}');\n`;
  };

  javascriptGenerator.forBlock['spike_motor_speed'] = function (block) {
    const port = block.getFieldValue('PORT') || 'A';
    const pct = Number(block.getFieldValue('PCT'));
    return `spike_motor_speed('${port}', ${Number.isFinite(pct) ? pct : 75});\n`;
  };

  javascriptGenerator.forBlock['spike_speed'] = function (block) {
    const pct = Number(block.getFieldValue('PCT'));
    return `spike_speed(${Number.isFinite(pct) ? pct : 50});\n`;
  };

  javascriptGenerator.forBlock['spike_stop'] = function () {
    return 'spike_stop_motors();\n';
  };
}

export function defaultStartBlocks(): string {
  return `<xml xmlns="https://developers.google.com/blockly/xml">
  <block type="spike_start" x="48" y="32">
    <next>
      <block type="spike_set_motors">
        <field name="LEFT">A</field>
        <field name="RIGHT">B</field>
        <next>
          <block type="spike_speed">
            <field name="PCT">55</field>
            <next>
              <block type="spike_move">
                <field name="DIR">fwd</field>
                <field name="AMOUNT">8</field>
                <field name="UNIT">rot</field>
              </block>
            </next>
          </block>
        </next>
      </block>
    </next>
  </block>
</xml>`;
}

export const WORKSPACE_STORAGE_PREFIX = 'cj-spike-ws-v8';
