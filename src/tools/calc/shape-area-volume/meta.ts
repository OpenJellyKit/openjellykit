import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'shape-area-volume',
  category: 'calc',
  title: 'Area and Volume Calculator',
  description:
    'Area and perimeter of flat shapes, and volume and surface area of solids, from squares and circles to cones, pyramids and tori.',
  intro:
    'Choose a shape, enter its measurements and read off what you need: area and perimeter for ten flat shapes, volume and surface area for nine solids. Extra figures come with each one, such as the diagonal of a rectangle, the slant height of a cone or the apothem of a regular polygon.\n\nPick a unit and every result carries it, squared for areas and cubed for volumes. For solids measured in a length unit, the volume is also given in litres and US gallons, which helps when sizing a tank, a planter or a pot.',
  keywords: [
    'area calculator',
    'volume calculator',
    'surface area',
    'perimeter',
    'circumference',
    'cylinder volume',
    'cone volume',
    'sphere volume',
    'circle area',
    'pyramid',
    'frustum',
    'geometry',
    'litres',
  ],
  related: [
    'calc/triangle-calculator',
    'calc/area-converter',
    'calc/volume-converter',
    'calc/length-converter',
    'calc/unit-converter',
  ],
  howItWorks: [
    'Each shape uses its standard formula: π r² for a circle, length × width × height for a box, one third of base area × height for cones and pyramids, and so on.',
    'A triangle is worked out from its three sides with a form of Heron’s formula that stays accurate for very thin triangles.',
    'An ellipse’s perimeter has no exact elementary formula, so it is given by Ramanujan’s close approximation and marked as such.',
    'Capacity in litres comes from the volume and the exact length of the chosen unit: 1 inch is 2.54 cm, and a US gallon is 3.785411784 litres.',
  ],
  faq: [
    {
      q: 'Which measurements does each shape need?',
      a: 'Only the ones that fix it: a radius for a sphere, a radius and height for a cylinder or cone, two radii and a height for a truncated cone. A circle takes any one of its radius, diameter, circumference or area, and shows each formula with your number put in. The form shows just the fields for the shape you choose.',
    },
    {
      q: 'Why is the trapezoid isosceles?',
      a: 'Two parallel sides and a height fix the area of any trapezoid, but not its perimeter. Assuming the two slanted sides are equal makes the perimeter definite; the slanted side length is shown so you can check it against your shape.',
    },
    {
      q: 'What does the surface area of a solid include?',
      a: 'The whole outside, ends included: both circles of a cylinder, the base of a cone or pyramid, the flat face of a hemisphere. The curved or side surface alone is listed separately where it differs.',
    },
    {
      q: 'Are there limits on the sizes?',
      a: 'Each measurement must be greater than zero and under one billion, and impossible combinations, such as triangle sides that cannot meet, are refused with an explanation.',
    },
    {
      q: 'Is anything I enter stored?',
      a: 'Nothing is sent anywhere; the calculation happens in this page. The measurements are kept in the page address so that a copied link reopens the same shape.',
    },
  ],
});
