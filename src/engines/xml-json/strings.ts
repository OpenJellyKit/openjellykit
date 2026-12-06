import { defineStrings } from '@/lib/strings';

export const s = defineStrings('engines/xml-json', {
  tooDeep: (max: number) =>
    `The JSON is nested more than ${max} levels deep, too deep to write as XML.`,
  badRoot: (name: string) => `“${name}” cannot be the name of an XML element.`,
  badRootDetail:
    'A name starts with a letter or an underscore and holds only letters, digits, hyphens, underscores and periods.',
  attributeNotScalar: (key: string) =>
    `“${key}” would be an attribute, but it holds an object or a list. Attributes hold a single value.`,
  duplicateAttribute: (name: string, element: string) =>
    `Two keys would both become the attribute “${name}” of “${element}”, and an element can have each attribute only once.`,
  attributeGroupNotObject: (key: string) =>
    `“${key}” should hold an object of attribute names and values.`,
});
