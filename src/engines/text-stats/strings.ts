import { defineStrings } from '@/lib/strings';

export const s = defineStrings('engines/text-stats', {
  /**
   * Short, frequent English words that tell little about what a text is about.
   * Space separated. A translation replaces the list with its own language's.
   */
  commonWords:
    'a about above after again against all almost also although am among an and another any are around as at be because been before being below between both but by can cannot could did do does doing down during each either else even ever every few for from further get gets got had has have having he her here hers herself him himself his how however i if in into is it its itself just less like many may me might mine more most much must my myself neither no nor not now of off often on once one only or other ought our ours ourselves out over own per quite rather same shall she should since so some still such than that the their theirs them themselves then there these they this those though through thus to too under until up upon us very via was we well were what whatever when where whether which while who whom whose why will with within without would yet you your yours yourself yourselves',
});
