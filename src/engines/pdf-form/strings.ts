import { defineStrings } from '@/lib/strings';

export const s = defineStrings('engines/pdf-form', {
  couldNotRead: 'This file could not be read as a PDF.',
  damaged:
    'It may be damaged, or not a PDF at all. Opening it in a PDF reader and saving a fresh copy may repair it.',
  encrypted: 'This PDF is encrypted.',
  encryptedHelp:
    'This tool cannot read the form of an encrypted PDF. Remove the protection first, then try again.',
  formUnreadable: 'The form in this PDF is too damaged to read.',
  unknownField: (name: string) => `This PDF has no form field called “${name}”.`,
  tooLong: (name: string, max: number) => `“${name}” takes at most ${max} characters.`,
  notAnOption: (name: string, value: string) =>
    `“${value}” is not one of the choices for “${name}”.`,
  wrongValue: (name: string) => `The value given for “${name}” does not fit that kind of field.`,
  cannotSet: (name: string) => `“${name}” could not be changed: the field is malformed.`,
  cannotFlattenCharacters: (name: string, characters: string) =>
    `“${name}” contains characters that cannot be drawn into the page: ${characters}.`,
  cannotFlattenCharactersHelp:
    'Flattening draws each value with a built-in font that covers Western European text only. Leave flattening off: PDF readers then draw these values themselves.',
  cannotFlattenField: (name: string) =>
    `“${name}” has no appearance that can be drawn into the page.`,
  cannotFlatten: 'The form could not be drawn into the page.',
  cannotFlattenHelp: 'Leave flattening off to keep the form fillable instead.',
});
