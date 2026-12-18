package dev.nla.ingestion;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.BufferedReader;
import java.io.StringReader;
import org.junit.jupiter.api.Test;

/** T-5.3.2: NDJSON from the parser is read the same with LF and CRLF line ends. */
class FileParserClientTest {
  @Test
  void readsRecordsWithLfAndCrlfLineEnds() throws Exception {
    var reader =
        new BufferedReader(
            new StringReader("{\"a\":1}\r\n{\"row\":[\"Hà Nội\"]}\n{\"row\":[]}\r\n"));
    assertThat(FileParserClient.boundedLine(reader, 1024)).isEqualTo("{\"a\":1}");
    assertThat(FileParserClient.boundedLine(reader, 1024)).isEqualTo("{\"row\":[\"Hà Nội\"]}");
    assertThat(FileParserClient.boundedLine(reader, 1024)).isEqualTo("{\"row\":[]}");
    assertThat(FileParserClient.boundedLine(reader, 1024)).isNull();
  }

  @Test
  void keepsCarriageReturnsInsideValues() throws Exception {
    var reader = new BufferedReader(new StringReader("{\"row\":[\"a\\rb\"]}\r"));
    assertThat(FileParserClient.boundedLine(reader, 1024)).isEqualTo("{\"row\":[\"a\\rb\"]}");
  }
}
