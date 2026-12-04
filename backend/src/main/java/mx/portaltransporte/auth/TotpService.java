package mx.portaltransporte.auth;

import com.google.zxing.BarcodeFormat;
import com.google.zxing.WriterException;
import com.google.zxing.client.j2se.MatrixToImageWriter;
import com.google.zxing.qrcode.QRCodeWriter;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.net.URLEncoder;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.Instant;
import java.util.Base64;
import java.util.HexFormat;
import java.util.Locale;
import java.util.OptionalLong;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.stereotype.Component;

// Actor: sistema. Técnica: TOTP RFC 6238 y QR generado dentro del portal.
@Component
class TotpService {
  private static final String ISSUER = "Portal de Transporte";
  private static final String BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  private static final int STEP_SECONDS = 30;
  private final SecureRandom random = new SecureRandom();

  String generateSecret() {
    byte[] secret = new byte[20];
    random.nextBytes(secret);
    return HexFormat.of().formatHex(secret);
  }

  String qrDataUrl(String secret, String username) {
    String issuer = encode(ISSUER);
    String uri = "otpauth://totp/" + issuer + ":" + encode(username)
        + "?secret=" + base32(HexFormat.of().parseHex(secret)) + "&issuer=" + issuer;
    try {
      var matrix = new QRCodeWriter().encode(uri, BarcodeFormat.QR_CODE, 232, 232);
      var image = new ByteArrayOutputStream();
      MatrixToImageWriter.writeToStream(matrix, "PNG", image);
      return "data:image/png;base64," + Base64.getEncoder().encodeToString(image.toByteArray());
    } catch (WriterException | IOException exception) {
      throw new IllegalStateException("Unable to generate authenticator QR", exception);
    }
  }

  OptionalLong verify(String secret, String code, Instant now, long lastStep) {
    long current = now.getEpochSecond() / STEP_SECONDS;
    byte[] key = HexFormat.of().parseHex(secret);
    byte[] submitted = code.getBytes(StandardCharsets.US_ASCII);
    for (long step = current + 1; step >= current - 1 && step > lastStep; step--) {
      if (MessageDigest.isEqual(submitted, generateCode(key, step))) {
        return OptionalLong.of(step);
      }
    }
    return OptionalLong.empty();
  }

  private byte[] generateCode(byte[] key, long step) {
    try {
      Mac mac = Mac.getInstance("HmacSHA1");
      mac.init(new SecretKeySpec(key, "HmacSHA1"));
      byte[] hash = mac.doFinal(ByteBuffer.allocate(Long.BYTES).putLong(step).array());
      int offset = hash[hash.length - 1] & 0x0f;
      int value = ByteBuffer.wrap(hash).getInt(offset) & Integer.MAX_VALUE;
      return String.format(Locale.ROOT, "%06d", value % 1_000_000).getBytes(StandardCharsets.US_ASCII);
    } catch (GeneralSecurityException exception) {
      throw new IllegalStateException("Unable to verify authenticator code", exception);
    }
  }

  private String base32(byte[] bytes) {
    StringBuilder encoded = new StringBuilder();
    int buffer = 0;
    int bits = 0;
    for (byte value : bytes) {
      buffer = (buffer << 8) | (value & 0xff);
      bits += 8;
      while (bits >= 5) {
        bits -= 5;
        encoded.append(BASE32.charAt((buffer >>> bits) & 31));
      }
    }
    return encoded.toString();
  }

  private String encode(String value) {
    return URLEncoder.encode(value, StandardCharsets.UTF_8).replace("+", "%20");
  }
}
