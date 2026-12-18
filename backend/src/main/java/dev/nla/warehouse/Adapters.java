package dev.nla.warehouse;

import dev.nla.common.ApiException;
import dev.nla.common.Json;
import java.util.*;
import org.springframework.core.env.Environment;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;

@Component
public class Adapters {
  private final Map<String, WarehouseAdapter> adapters;
  private final Environment env;
  private final Set<String> hosts;

  public Adapters(Environment env) {
    this.env = env;
    // TLS is required for registered warehouses; only the isolated local Docker Chinook
    // databases (CHINOOK_DOCKER=true) run without it. nla.warehouse-tls overrides both.
    boolean localDocker = env.getProperty("CHINOOK_DOCKER", Boolean.class, false);
    boolean tls = env.getProperty("nla.warehouse-tls", Boolean.class, !localDocker);
    this.adapters =
        Map.of(
            "POSTGRESQL",
            new PostgreSqlWarehouseAdapter(tls),
            "MYSQL",
            new MySqlWarehouseAdapter(tls, env.getProperty("NLA_MYSQL_RSA_PUBLIC_KEY", "")),
            "SQL_SERVER",
            new SqlServerWarehouseAdapter(tls));
    var routes = routes(env.getProperty("NLA_WAREHOUSE_HOST_ROUTES", ""));
    for (var adapter : adapters.values()) ((JdbcWarehouseAdapter) adapter).routeHosts(routes);
    hosts =
        new HashSet<>(
            Arrays.asList(env.getProperty("nla.allowed-hosts", "127.0.0.1,localhost").split(",")));
  }

  /**
   * Parses {@code registered=reachable} pairs separated by commas, e.g. {@code
   * 127.0.0.1=host.docker.internal}. Both sides must be plain host names or addresses.
   */
  static Map<String, String> routes(String value) {
    var out = new LinkedHashMap<String, String>();
    for (String pair : value.split(",")) {
      if (pair.isBlank()) continue;
      String[] parts = pair.trim().split("=", -1);
      if (parts.length != 2
          || !parts[0].trim().matches("[A-Za-z0-9_.-]{1,253}")
          || !parts[1].trim().matches("[A-Za-z0-9_.-]{1,253}"))
        throw new IllegalStateException("NLA_WAREHOUSE_HOST_ROUTES must be host=host pairs.");
      out.put(parts[0].trim(), parts[1].trim());
    }
    return out;
  }

  public WarehouseAdapter get(Map<String, Object> w) {
    validate(w);
    return adapters.get(Json.str(w, "engine"));
  }

  public void validate(Map<String, Object> w) {
    if (!adapters.containsKey(Json.str(w, "engine")))
      throw ApiException.bad("Engine không hợp lệ.");
    if (!hosts.contains(Json.str(w, "host")))
      throw new ApiException(
          HttpStatus.FORBIDDEN,
          "FORBIDDEN",
          "Host warehouse không nằm trong allowlist của server.");
    for (String field : List.of("host", "database", "username"))
      if (!Json.str(w, field).matches("[\\p{L}\\p{N}_. -]{1,253}"))
        throw ApiException.bad("Cấu hình kết nối không hợp lệ.");
    if (!(w.get("port") instanceof Number port) || port.intValue() < 1 || port.intValue() > 65535)
      throw ApiException.bad("Port không hợp lệ.");
  }

  public String password(String reference) {
    if (!reference.matches("env:[A-Z][A-Z0-9_]{1,99}"))
      throw ApiException.bad("Credential reference phải là env:NAME được cấu hình trên server.");
    String value = env.getProperty(reference.substring(4));
    if (value == null || value.isBlank())
      throw new ApiException(
          HttpStatus.SERVICE_UNAVAILABLE,
          "WAREHOUSE_CONNECTION_ERROR",
          "Credential reference chưa được cấu hình.");
    return value;
  }
}
