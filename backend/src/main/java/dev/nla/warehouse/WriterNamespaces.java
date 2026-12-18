package dev.nla.warehouse;

import java.sql.Connection;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.List;

/**
 * Namespaces in which the connected writer may really create tables (T-5.2.1). Asked from the
 * database itself, so an existing schema the writer can merely see, such as a business schema, is
 * never reported as a load target.
 */
public final class WriterNamespaces {
  private WriterNamespaces() {}

  public static List<String> creatable(Connection connection, String engine) throws SQLException {
    String sql =
        switch (engine) {
          case "POSTGRESQL" ->
              "SELECT nspname FROM pg_namespace WHERE"
                  + " has_schema_privilege(current_user,oid,'CREATE') AND"
                  + " has_schema_privilege(current_user,oid,'USAGE') AND nspname NOT LIKE 'pg_%'"
                  + " ORDER BY nspname";
          case "MYSQL" ->
              "SELECT DISTINCT TABLE_SCHEMA FROM information_schema.SCHEMA_PRIVILEGES WHERE"
                  + " REPLACE(GRANTEE,CHAR(39),'')=CURRENT_USER() AND PRIVILEGE_TYPE='CREATE' ORDER"
                  + " BY TABLE_SCHEMA";
          case "SQL_SERVER" ->
              "SELECT name FROM sys.schemas WHERE HAS_PERMS_BY_NAME(name,'SCHEMA','ALTER')=1 AND"
                  + " HAS_PERMS_BY_NAME(DB_NAME(),'DATABASE','CREATE TABLE')=1 AND name NOT IN"
                  + " ('sys','INFORMATION_SCHEMA') ORDER BY name";
          default -> throw new SQLException("Unsupported engine");
        };
    List<String> namespaces = new ArrayList<>();
    try (var statement = connection.createStatement()) {
      statement.setQueryTimeout(10);
      try (var result = statement.executeQuery(sql)) {
        while (result.next()) namespaces.add(result.getString(1));
      }
    }
    return namespaces;
  }
}
