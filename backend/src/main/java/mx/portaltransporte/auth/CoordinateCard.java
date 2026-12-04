package mx.portaltransporte.auth;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.List;
import java.util.Locale;
import java.util.stream.IntStream;

final class CoordinateCard {
  private static final int SIDE = 5;
  private static final int CELLS = SIDE * SIDE;
  private static final int CODE_LENGTH = 3;
  private static final int PAIRS = CELLS * (CELLS - 1);
  private static final String ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  private final SecureRandom random = new SecureRandom();

  String generate() {
    return IntStream.range(0, CELLS * CODE_LENGTH)
        .mapToObj(i -> String.valueOf(ALPHABET.charAt(random.nextInt(ALPHABET.length()))))
        .collect(java.util.stream.Collectors.joining());
  }

  int choosePair(Integer previous) {
    int next = random.nextInt(PAIRS);
    if (previous == null) return next;
    var oldCells = cells(previous);
    while (cells(next).containsAll(oldCells)) {
      next = random.nextInt(PAIRS);
    }
    return next;
  }

  List<String> coordinates(int pair) {
    return cells(pair).stream().map(i -> String.valueOf((char) ('A' + i % SIDE)) + (1 + i / SIDE)).toList();
  }

  List<String> values(String card) {
    return IntStream.range(0, CELLS).mapToObj(i -> valueAt(card, i)).toList();
  }

  boolean matches(String card, int pair, String first, String second) {
    var cells = cells(pair);
    String submitted = (first + second).toUpperCase(Locale.ROOT);
    String expected = valueAt(card, cells.get(0)) + valueAt(card, cells.get(1));
    return MessageDigest.isEqual(expected.getBytes(StandardCharsets.US_ASCII), submitted.getBytes(StandardCharsets.US_ASCII));
  }

  private List<Integer> cells(int pair) {
    int first = pair / (CELLS - 1);
    int second = pair % (CELLS - 1);
    return List.of(first, second >= first ? second + 1 : second);
  }

  private String valueAt(String card, int index) {
    return card.substring(index * CODE_LENGTH, (index + 1) * CODE_LENGTH);
  }
}
