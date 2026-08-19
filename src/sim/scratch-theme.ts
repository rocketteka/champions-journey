import * as Blockly from 'blockly';

/** SPIKE App / Scratch colours (Movement = magenta). */
export function spikeScratchTheme(): Blockly.Theme {
  return Blockly.Theme.defineTheme('spikeScratch', {
    name: 'spikeScratch',
    base: Blockly.Themes.Zelos,
    blockStyles: {
      spike_motion: {
        colourPrimary: '#CF63CF',
        colourSecondary: '#C94FC9',
        colourTertiary: '#BD42BD',
      },
      spike_motor: {
        colourPrimary: '#4C97FF',
        colourSecondary: '#4280D7',
        colourTertiary: '#3373CC',
      },
      spike_events: {
        colourPrimary: '#FFBF00',
        colourSecondary: '#E6AC00',
        colourTertiary: '#CC9900',
      },
      spike_control: {
        colourPrimary: '#FFAB19',
        colourSecondary: '#EC9C13',
        colourTertiary: '#CF8B17',
      },
      math_blocks: {
        colourPrimary: '#59C059',
        colourSecondary: '#46B946',
        colourTertiary: '#389438',
      },
    },
    categoryStyles: {
      spike_motion_category: { colour: '#CF63CF' },
      spike_motor_category: { colour: '#4C97FF' },
      spike_events_category: { colour: '#FFBF00' },
    },
    componentStyles: {
      workspaceBackgroundColour: '#E9EEF8',
      toolboxBackgroundColour: '#FFFFFF',
      toolboxForegroundColour: '#575E75',
      flyoutBackgroundColour: '#F7F0F8',
      flyoutForegroundColour: '#575E75',
      flyoutOpacity: 1,
      scrollbarColour: '#C0C8E0',
      insertionMarkerColour: '#000000',
      insertionMarkerOpacity: 0.2,
      cursorColour: '#0FBD8C',
    },
    fontStyle: {
      family: '"Helvetica Neue", Helvetica, Arial, sans-serif',
      weight: 'bold',
      size: 12,
    },
  });
}
