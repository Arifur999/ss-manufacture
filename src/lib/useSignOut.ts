import toast from 'react-hot-toast'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { useLang } from '../context/LanguageContext'

/**
 * Signing out, in the one order that works, for every screen that offers it.
 *
 * Written out at each call site it drifted: the sidebar, the plan page and
 * the approval screen each had their own copy, and the ordering below - the
 * part that is easy to get wrong and hard to see - was fixed in two of them
 * and left as it was in the third.
 */
export function useSignOut() {
  const { signOut } = useAuth()
  const { t } = useLang()
  const navigate = useNavigate()

  return function handleSignOut() {
    // Not awaited before moving on. signOut clears the session at once and
    // only then waits for the server; navigating in the same tick lets React
    // render the cleared session and /login together, where awaiting first
    // let the current route redirect a signed-out visitor to /register
    // meanwhile - a flash of the wrong page on the way out.
    void signOut()
    navigate('/login', { replace: true })
    toast.success(t('common_signedOut'))
  }
}
