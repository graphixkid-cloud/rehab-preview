package app.mendpace.googlesignin

import android.util.Log
import androidx.credentials.ClearCredentialStateRequest
import androidx.credentials.CredentialManager
import androidx.credentials.CustomCredential
import androidx.credentials.GetCredentialRequest
import androidx.credentials.GetCredentialResponse
import androidx.credentials.exceptions.GetCredentialCancellationException
import androidx.credentials.exceptions.GetCredentialException
import androidx.credentials.exceptions.NoCredentialException
import com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import kotlinx.coroutines.delay

private class NoAccountException : CodedException("ERR_NO_ACCOUNT", "No Google account on this phone", null)

private class SignInFailedException(cause: Throwable) : CodedException("ERR_SIGN_IN", "Google sign-in failed", cause)

/** Sign in with Google through Android's Credential Manager. The server checks the token; nothing here is trusted by itself. */
class GoogleSignInModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("GoogleSignIn")

    /** Null when the patient closes Google's sheet. */
    AsyncFunction("signIn") Coroutine { serverClientId: String ->
      val activity = appContext.currentActivity ?: throw Exceptions.MissingActivity()
      val request = GetCredentialRequest.Builder()
        .addCredentialOption(GetSignInWithGoogleOption.Builder(serverClientId).build())
        .build()
      try {
        val manager = CredentialManager.create(activity)
        // Android also answers "no credential" when Google takes more than about 3 seconds: on a busy phone, or when Google
        // Play services has to start first. So try up to three times, with a pause that lets it finish starting.
        suspend fun ask(triesLeft: Int): GetCredentialResponse = try {
          manager.getCredential(activity, request)
        } catch (e: NoCredentialException) {
          if (triesLeft == 0) throw e
          Log.w("GoogleSignIn", "No answer, trying again: ${e.message}")
          delay(2000)
          ask(triesLeft - 1)
        }
        val credential = ask(2).credential
        if (credential !is CustomCredential || credential.type != GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL) {
          throw SignInFailedException(IllegalStateException("Unexpected credential ${credential.type}"))
        }
        val google = GoogleIdTokenCredential.createFrom(credential.data)
        return@Coroutine mapOf("idToken" to google.idToken, "name" to (google.givenName ?: google.displayName))
      } catch (e: GetCredentialCancellationException) {
        // Google also answers "cancelled" when this build's signing key isn't registered in Google Cloud, so leave a trace.
        Log.w("GoogleSignIn", "Cancelled: ${e.message}")
        return@Coroutine null
      } catch (e: NoCredentialException) {
        Log.w("GoogleSignIn", "No answer: ${e.message}")
        throw NoAccountException()
      } catch (e: GetCredentialException) {
        Log.w("GoogleSignIn", "${e.type}: ${e.message}")
        throw SignInFailedException(e)
      }
    }

    /** After signing out, so the next sign-in lets the patient pick an account again. */
    AsyncFunction("signOut") Coroutine { ->
      val context = appContext.reactContext ?: throw Exceptions.ReactContextLost()
      CredentialManager.create(context).clearCredentialState(ClearCredentialStateRequest())
    }
  }
}
