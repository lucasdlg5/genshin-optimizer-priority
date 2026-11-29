import { objKeyMap } from '@genshin-optimizer/common/util'
import { allArtifactSetKeys } from '@genshin-optimizer/gi/consts'
import { UIData } from '@genshin-optimizer/gi/uidata'
import { constant } from '@genshin-optimizer/gi/wr'
import { allNonstackBuffs } from '@genshin-optimizer/gi/wr-types'
import {
  buildAutoArtifactSetConditionals,
  buildMaxArtifactConditionals,
} from './maxArtifactCondsUtil'

describe('buildMaxArtifactConditionals', () => {
  it('activates single-state, numeric max-stack, elemental, and multi-state artifact conditionals without setting Gilded Dreams manual overrides', () => {
    const fakeData = new UIData(
      {
        charKey: constant('KamisatoAyaka'),
        artSet: objKeyMap(allArtifactSetKeys, () => constant(4)),
        nonStacking: objKeyMap(allNonstackBuffs, () =>
          constant('KamisatoAyaka')
        ),
      },
      undefined
    )

    const result = buildMaxArtifactConditionals(
      { GildedDreams: { overrideSame: '3', overrideOther: '0' } },
      'KamisatoAyaka',
      fakeData
    )

    // Crimson Witch of Flames max stack = '3'
    expect(result.CrimsonWitchOfFlames?.stack).toBe('3')
    // Marechaussee Hunter max stack = '3'
    expect(result.MarechausseeHunter).toBeDefined()
    expect(Object.values(result.MarechausseeHunter ?? {})).toContain('3')
    // Song of Days Past max healing = '15000'
    expect(result.SongOfDaysPast?.healing).toBe('15000')
    // Blizzard Strayer highest option = 'frozen'
    expect(Object.values(result.BlizzardStrayer ?? {})).toContain('frozen')
    // Archaic Petra matches Cryo character element
    expect(result.ArchaicPetra?.element).toBe('cryo')
    // Gilded Dreams activates passive='on' and clears overrideSame / overrideOther so Team Settings auto-tally is used
    expect(result.GildedDreams?.passive).toBe('on')
    expect(result.GildedDreams?.overrideSame).toBeUndefined()
    expect(result.GildedDreams?.overrideOther).toBeUndefined()
    // Viridescent Venerer multiple states all enabled
    expect(result.ViridescentVenerer?.swirlcryo).toBe('cryo')
    expect(result.ViridescentVenerer?.swirlpyro).toBe('pyro')
  })

  it('auto-selects 4pc conditionals matching Team Settings elements (e.g. 2 Cryo, 2 Pyro) when enabling a 4pc set', () => {
    const fakeData = new UIData(
      {
        charKey: constant('Kaeya'),
        artSet: objKeyMap(allArtifactSetKeys, () => constant(4)),
        nonStacking: objKeyMap(allNonstackBuffs, () => constant('Kaeya')),
      },
      undefined
    )
    const teamEles = ['cryo', 'pyro', 'pyro', 'cryo'] as const

    // Gilded Dreams: enables passive and clears stale manual overrides so 1 same + 2 other auto-applies
    const gd = buildAutoArtifactSetConditionals(
      { GildedDreams: { overrideSame: '3', overrideOther: '3' } },
      'GildedDreams',
      'Kaeya',
      fakeData,
      [...teamEles]
    )
    expect(gd.GildedDreams?.passive).toBe('on')
    expect(gd.GildedDreams?.overrideSame).toBeUndefined()
    expect(gd.GildedDreams?.overrideOther).toBeUndefined()

    // Viridescent Venerer: selects only Cryo & Pyro swirls from the team
    const vv = buildAutoArtifactSetConditionals(
      {},
      'ViridescentVenerer',
      'Kaeya',
      fakeData,
      [...teamEles]
    )
    expect(vv.ViridescentVenerer?.swirlcryo).toBe('cryo')
    expect(vv.ViridescentVenerer?.swirlpyro).toBe('pyro')
    expect(vv.ViridescentVenerer?.swirlhydro).toBeUndefined()
    expect(vv.ViridescentVenerer?.swirlelectro).toBeUndefined()

    // Scroll of the Hero of Cinder City: selects Cryo & Pyro from the team
    const scroll = buildAutoArtifactSetConditionals(
      {},
      'ScrollOfTheHeroOfCinderCity',
      'Kaeya',
      fakeData,
      [...teamEles]
    )
    expect(scroll.ScrollOfTheHeroOfCinderCity?.react_cryo).toBe('cryo')
    expect(scroll.ScrollOfTheHeroOfCinderCity?.nightsoul_cryo).toBe('cryo')
    expect(scroll.ScrollOfTheHeroOfCinderCity?.react_pyro).toBe('pyro')
    expect(scroll.ScrollOfTheHeroOfCinderCity?.nightsoul_pyro).toBe('pyro')
  })
})
