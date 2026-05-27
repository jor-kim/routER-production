import AsyncStorage from '@react-native-async-storage/async-storage'

export const SUGGESTIONS_SNAPSHOT_KEY = 'router-suggestions-snapshot'

export type SuggestionRankRowPersisted = {
  hospitalId: string
  offloadMinutes: number
  travelMinutes: number
  rank: number
}

export type SuggestionsSnapshot = {
  rankingTitle: string
  rows: SuggestionRankRowPersisted[]
  selectedOptionId: string | null
  selectedLevels: string[]
}

export async function saveSuggestionsSnapshot(snapshot: SuggestionsSnapshot): Promise<void> {
  await AsyncStorage.setItem(SUGGESTIONS_SNAPSHOT_KEY, JSON.stringify(snapshot))
}

export async function loadSuggestionsSnapshot(): Promise<SuggestionsSnapshot | null> {
  try {
    const raw = await AsyncStorage.getItem(SUGGESTIONS_SNAPSHOT_KEY)
    if (!raw) return null
    const p = JSON.parse(raw) as SuggestionsSnapshot
    if (!p || typeof p.rankingTitle !== 'string' || !Array.isArray(p.rows)) return null
    return {
      rankingTitle: p.rankingTitle,
      rows: p.rows,
      selectedOptionId: p.selectedOptionId ?? null,
      selectedLevels: Array.isArray(p.selectedLevels) ? p.selectedLevels : [],
    }
  } catch {
    return null
  }
}

export async function clearSuggestionsSnapshot(): Promise<void> {
  await AsyncStorage.removeItem(SUGGESTIONS_SNAPSHOT_KEY)
}
