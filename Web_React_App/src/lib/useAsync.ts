import { useCallback, useState } from 'react'
import { toErrorMessage } from './uiError'

export function useAsync<TArgs extends unknown[], TResult>(
  fn: (...args: TArgs) => Promise<TResult>,
) {
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string>('')

  const run = useCallback(
    async (...args: TArgs): Promise<TResult | null> => {
      setLoading(true)
      setError('')
      try {
        return await fn(...args)
      } catch (err) {
        setError(toErrorMessage(err))
        return null
      } finally {
        setLoading(false)
      }
    },
    [fn],
  )

  return { run, loading, error, setError }
}

