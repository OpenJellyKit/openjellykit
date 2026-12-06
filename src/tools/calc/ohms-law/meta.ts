import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'ohms-law',
  category: 'calc',
  title: 'Ohm’s Law Calculator',
  description:
    'Enter any two of voltage, current, resistance and power to work out the other two, with SI prefixes like mA and kΩ.',
  intro:
    'Fill in two of the four values and leave the other two empty: this calculator works out the missing pair with Ohm’s law (V = I × R) and the power law (P = V × I). It is the everyday check for picking an LED’s series resistor, sizing a heater element or seeing how hot a resistor will run.\n\nType values the way they appear on a schematic: 4.7k for 4,700 ohms, 20m for 20 milliamps, 250mW for a quarter watt. Results are shown with the nearest SI prefix to six significant figures, each labelled with the formula that produced it, and also to fifteen figures for copying.',
  keywords: [
    'voltage calculator',
    'current calculator',
    'resistance calculator',
    'power calculator',
    'watts volts amps',
    'v = ir',
    'p = vi',
    'led resistor',
    'electronics',
    'amps to watts',
  ],
  related: [
    'calc/resistor-color-code',
    'calc/electricity-cost-calculator',
    'calc/scientific-calculator',
    'calc/unit-converter',
  ],
  howItWorks: [
    'Ohm’s law links voltage, current and resistance: V = I × R. The power a resistor turns into heat is P = V × I. Together they give all four values from any two.',
    'From resistance and power, voltage and current come from square roots (V = √(P × R)), so the positive root is shown.',
    'Values are ordinary double-precision numbers. Very small floating-point noise is rounded away before display.',
  ],
  faq: [
    {
      q: 'Which two values can I enter?',
      a: 'Any two of the four. Enter exactly two: with three or four, the values could contradict each other, so the calculator asks you to clear the ones you want worked out.',
    },
    {
      q: 'How do I type milliamps or kilohms?',
      a: 'Add an SI prefix after the number: p, n, u or µ, m, k, M, G or T. Case matters as in SI, so 5m is 0.005 and 5M is five million. A unit after it, such as mA or kΩ, is allowed and ignored.',
    },
    {
      q: 'Can I enter negative values?',
      a: 'Voltage and current can be negative together, meaning they run opposite to the direction you chose. Resistance must be above zero and power cannot be negative, because a resistor only turns energy into heat.',
    },
    {
      q: 'Does this work for AC circuits?',
      a: 'For purely resistive loads, using RMS voltage and current, yes. Circuits with capacitors or inductors need impedance and phase, which this calculator does not handle.',
    },
  ],
});
