package mx.portaltransporte.auth;

import java.nio.charset.StandardCharsets;
import java.security.AlgorithmParameters;
import java.security.GeneralSecurityException;
import java.security.KeyFactory;
import java.security.Signature;
import java.security.interfaces.ECPublicKey;
import java.security.spec.ECGenParameterSpec;
import java.security.spec.ECParameterSpec;
import java.security.spec.X509EncodedKeySpec;
import java.util.Base64;

final class KeyFileProof {
  private static final String PURPOSE = "portal-transporte:keyfile:v1:";

  byte[] decodePublicKey(String encoded) {
    if (encoded == null) return null;
    try {
      return Base64.getUrlDecoder().decode(encoded);
    } catch (IllegalArgumentException invalid) {
      return null;
    }
  }

  boolean verify(byte[] publicKey, String challenge, String proof) {
    if (publicKey == null || proof == null) return false;
    try {
      var parameters = AlgorithmParameters.getInstance("EC");
      parameters.init(new ECGenParameterSpec("secp256r1"));
      var expected = parameters.getParameterSpec(ECParameterSpec.class);
      var key = (ECPublicKey) KeyFactory.getInstance("EC").generatePublic(new X509EncodedKeySpec(publicKey));
      var actual = key.getParams();
      if (!expected.getCurve().equals(actual.getCurve())
          || !expected.getGenerator().equals(actual.getGenerator())
          || !expected.getOrder().equals(actual.getOrder()) || expected.getCofactor() != actual.getCofactor()) return false;

      var verifier = Signature.getInstance("SHA256withECDSAinP1363Format");
      verifier.initVerify(key);
      verifier.update((PURPOSE + challenge).getBytes(StandardCharsets.UTF_8));
      return verifier.verify(Base64.getUrlDecoder().decode(proof));
    } catch (GeneralSecurityException | IllegalArgumentException invalid) {
      return false;
    }
  }
}
