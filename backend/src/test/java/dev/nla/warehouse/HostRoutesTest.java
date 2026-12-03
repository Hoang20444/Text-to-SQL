package dev.nla.warehouse;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dev.nla.common.ApiException;
import dev.nla.common.Json;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.mock.env.MockEnvironment;

/** T-8.3.2: a containerised backend reaches warehouses published on the host's loopback. */
class HostRoutesTest {
  private static Map<String, Object> warehouse(String engine, String host) {
    return Json.obj(
        "engine", engine, "host", host, "port", 55432, "database", "nla_chinook", "username", "r");
  }

  @Test
  void connectionsFollowTheRouteWhileTheAllowlistUsesTheRegisteredHost() {
    var adapters =
        new Adapters(
            new MockEnvironment()
                .withProperty("nla.warehouse-tls", "false")
                .withProperty("nla.allowed-hosts", "127.0.0.1")
                .withProperty("NLA_WAREHOUSE_HOST_ROUTES", "127.0.0.1=host.docker.internal"));
    for (String engine : new String[] {"POSTGRESQL", "MYSQL", "SQL_SERVER"}) {
      var adapter = (JdbcWarehouseAdapter) adapters.get(warehouse(engine, "127.0.0.1"));
      assertThat(adapter.jdbcUrl(warehouse(engine, "127.0.0.1")))
          .as(engine)
          .contains("host.docker.internal")
          .doesNotContain("127.0.0.1");
    }
    // The routed name itself is not a way around the allowlist.
    assertThatThrownBy(() -> adapters.get(warehouse("POSTGRESQL", "host.docker.internal")))
        .isInstanceOf(ApiException.class);
  }

  @Test
  void withoutRoutesTheRegisteredHostIsUsed() {
    var adapters = new Adapters(new MockEnvironment().withProperty("nla.warehouse-tls", "false"));
    var adapter = (JdbcWarehouseAdapter) adapters.get(warehouse("POSTGRESQL", "127.0.0.1"));
    assertThat(adapter.jdbcUrl(warehouse("POSTGRESQL", "127.0.0.1")))
        .startsWith("jdbc:postgresql://127.0.0.1:55432/");
  }

  @Test
  void malformedRoutesStopStartup() {
    assertThat(Adapters.routes(" a=b , c.d=e-f "))
        .containsEntry("a", "b")
        .containsEntry("c.d", "e-f");
    for (String bad : new String[] {"a", "a=b=c", "a=", "a b=c", "a=jdbc:x"})
      assertThatThrownBy(() -> Adapters.routes(bad)).isInstanceOf(IllegalStateException.class);
  }
}
