import {
  deepClone,
  evalIfFunc,
  layeredAssignment,
  objKeyMap,
} from '@genshin-optimizer/common/util'
import type {
  ArtifactSetKey,
  CharacterKey,
  ElementKey,
} from '@genshin-optimizer/gi/consts'
import { absorbableEle, allArtifactSetKeys } from '@genshin-optimizer/gi/consts'
import type { TeamCharacter } from '@genshin-optimizer/gi/db'
import { getArtSheet } from '@genshin-optimizer/gi/sheets'
import { getCharEle } from '@genshin-optimizer/gi/stats'
import type { UIData } from '@genshin-optimizer/gi/uidata'

type ConditionalValues = TeamCharacter['conditional']

const SKIP_CONDITIONAL_SUBKEYS = new Set([
  // Gilded Dreams manual member count overrides (leave auto team tally from Team Settings intact)
  'overrideSame',
  'overrideOther',
])

function pickMaxStateKey(
  stateKeys: string[],
  charEle: ElementKey,
  setKey: ArtifactSetKey
): string | undefined {
  if (!stateKeys.length) return undefined

  // For Archaic Petra / Tiny Miracle elemental selectors, prefer the character's own element if available
  if (setKey === 'ArchaicPetra' || setKey === 'TinyMiracle') {
    if (stateKeys.includes(charEle)) return charEle
    const fallback = absorbableEle.find((e) => stateKeys.includes(e))
    return fallback ?? stateKeys[stateKeys.length - 1]
  }

  // If all keys parse as finite numbers (e.g. stacks 1,2,3,4 or healing 1000..15000), pick the numeric maximum
  const numericEntries = stateKeys.map((k) => ({ k, n: Number(k) }))
  if (numericEntries.every(({ n }) => Number.isFinite(n))) {
    return numericEntries.reduce((best, cur) => (cur.n >= best.n ? cur : best))
      .k
  }

  // Otherwise pick the last state (e.g. BlizzardStrayer 'frozen' > 'cryo', single-state 'on', etc.)
  return stateKeys[stateKeys.length - 1]
}

function applyAutoConditionalsForSet(
  nextConditional: ConditionalValues,
  setKey: ArtifactSetKey,
  characterKey: CharacterKey,
  fakeData: UIData,
  teamMemberElements?: ElementKey[]
) {
  const charEle = getCharEle(characterKey)
  const teamEles = teamMemberElements?.length ? teamMemberElements : [charEle]
  const absorbableTeamEles = Array.from(
    new Set(
      teamEles.filter((e) =>
        absorbableEle.includes(e as (typeof absorbableEle)[number])
      )
    )
  )

  // Special handling for ScrollOfTheHeroOfCinderCity where states depend on UIData
  if (setKey === 'ScrollOfTheHeroOfCinderCity') {
    const otherTeamEles = teamEles.filter((e) => e !== charEle)
    const targetEles = Array.from(
      new Set([
        charEle,
        ...(otherTeamEles.length
          ? otherTeamEles
          : [absorbableEle.find((e) => e !== charEle) ?? 'pyro']),
      ])
    )
    for (const ele of targetEles) {
      layeredAssignment(nextConditional, [setKey, `react_${ele}`], ele)
      layeredAssignment(nextConditional, [setKey, `nightsoul_${ele}`], ele)
    }
    return
  }

  // Special handling for ViridescentVenerer: when team elements are explicitly provided, swirl only team absorbable elements
  if (
    setKey === 'ViridescentVenerer' &&
    teamMemberElements?.length &&
    absorbableTeamEles.length
  ) {
    if (nextConditional[setKey]) {
      for (const ele of absorbableEle) {
        delete nextConditional[setKey][`swirl${ele}`]
      }
    }
    for (const ele of absorbableTeamEles) {
      layeredAssignment(nextConditional, [setKey, `swirl${ele}`], ele)
    }
    return
  }

  const sheet = getArtSheet(setKey)
  if (!sheet) return

  for (const setNumKey of ['2', '4'] as const) {
    const effect = sheet.setEffects[setNumKey]
    if (!effect) continue

    for (const doc of effect.document) {
      if (!('states' in doc)) continue

      if ('path' in doc) {
        // Exclusive / Simple conditional
        const subKey = doc.path[doc.path.length - 1]
        if (SKIP_CONDITIONAL_SUBKEYS.has(subKey)) {
          if (nextConditional[setKey] && subKey in nextConditional[setKey]) {
            delete nextConditional[setKey][subKey]
          }
          continue
        }

        const statesObj = evalIfFunc(doc.states, fakeData)
        const stateKeys = Object.keys(statesObj)
        let chosen = pickMaxStateKey(stateKeys, charEle, setKey)
        if (
          setKey === 'ArchaicPetra' &&
          !stateKeys.includes(charEle) &&
          absorbableTeamEles.length
        ) {
          chosen = absorbableTeamEles[0]
        }
        if (chosen !== undefined) {
          layeredAssignment(nextConditional, doc.path, chosen)
        }
      } else {
        // Multiple conditional (e.g. Viridescent Venerer swirl elements when no team context)
        const statesObj = evalIfFunc(doc.states, fakeData)
        for (const [stateKey, st] of Object.entries(statesObj)) {
          if (st?.path) {
            layeredAssignment(nextConditional, st.path, stateKey)
          }
        }
      }
    }
  }
}

/**
 * Automatically configures the 2pc/4pc conditionals for a single artifact set
 * when the user enables its 4pc set, matching Team Settings elements (e.g. clearing
 * Gilded Dreams manual overrides so it auto-tallies the team, matching VV/Scroll/Petra elements).
 */
export function buildAutoArtifactSetConditionals(
  currentConditional: ConditionalValues,
  setKey: ArtifactSetKey,
  characterKey: CharacterKey,
  fakeData: UIData,
  teamMemberElements?: ElementKey[]
): ConditionalValues {
  const nextConditional = deepClone(currentConditional)
  applyAutoConditionalsForSet(
    nextConditional,
    setKey,
    characterKey,
    fakeData,
    teamMemberElements
  )
  return nextConditional
}

/**
 * Builds a copy of `currentConditional` where every artifact set conditional
 * is activated at its highest available option for `characterKey`, and returns
 * a cleared `artSetExclusion` (`{}`) so all 2pc, 4pc, and rainbow sets are allowed.
 */
export function buildMaxArtifactConditionals(
  currentConditional: ConditionalValues,
  characterKey: CharacterKey,
  fakeData: UIData,
  teamMemberElements?: ElementKey[]
): ConditionalValues {
  const nextConditional = deepClone(currentConditional)

  for (const setKey of allArtifactSetKeys) {
    applyAutoConditionalsForSet(
      nextConditional,
      setKey,
      characterKey,
      fakeData,
      teamMemberElements
    )
  }

  return nextConditional
}

export function getAllowedAllArtSetExclusion() {
  return objKeyMap([], () => [] as (2 | 4)[])
}
