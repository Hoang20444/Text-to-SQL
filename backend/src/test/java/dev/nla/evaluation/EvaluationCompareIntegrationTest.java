package dev.nla.evaluation;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import dev.nla.common.Json;
import dev.nla.store.Store;
import dev.nla.support.FakeAi;
import dev.nla.support.TestJwt;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpHeaders;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

/** T-8.1.2: run history is persisted in the metadata store and compared through the API. */
@SpringBootTest(
    properties = {
      "spring.config.import=",
      "nla.local-bootstrap=false",
      "OIDC_ISSUER_URI=" + TestJwt.ISSUER,
      "OIDC_AUDIENCE=" + TestJwt.AUDIENCE,
      "PYTHON_AI_TOKEN=" + FakeAi.TOKEN
    })
@AutoConfigureMockMvc
@Testcontainers
@Import(TestJwt.DecoderConfig.class)
class EvaluationCompareIntegrationTest {
  @Container @ServiceConnection
  static PostgreSQLContainer<?> db = new PostgreSQLContainer<>("postgres:16-alpine");

  static final FakeAi AI = new FakeAi();

  @DynamicPropertySource
  static void ai(DynamicPropertyRegistry registry) {
    registry.add("PYTHON_AI_URL", AI::url);
  }

  @AfterAll
  static void stopAi() {
    AI.stop();
  }

  @Autowired MockMvc mvc;
  @Autowired Store store;

  private void seedRun(String runId, String status, double equivalence, String... caseStatuses) {
    store.run(
        runId,
        "EVALUATION",
        Json.obj(
            "runId",
            runId,
            "status",
            status,
            "suiteId",
            "chinook-core",
            "suiteVersion",
            "1",
            "datasetId",
            "ds-pg",
            "model",
            "model-" + runId,
            "createdAt",
            "2026-12-03T00:00:00Z",
            "metrics",
            Json.obj("resultEquivalenceRate", equivalence)));
    for (int i = 0; i < caseStatuses.length; i++)
      store.run(
          runId + "-c" + i,
          "EVALUATION_CASE",
          Json.obj(
              "resultId",
              runId + "-c" + i,
              "runId",
              runId,
              "caseId",
              "case-" + i,
              "question",
              "Câu " + i,
              "status",
              caseStatuses[i]));
  }

  @BeforeEach
  void seed() {
    seedRun("run-old", "SUCCESS", 0.5, "PASSED", "FAILED");
    seedRun("run-new", "SUCCESS", 1.0, "PASSED", "PASSED");
    seedRun("run-busy", "RUNNING", 0.0);
  }

  private ResultActions compare(String token, String base, String target) throws Exception {
    return mvc.perform(
        get("/api/v1/evaluation/runs/compare")
            .param("baseRunId", base)
            .param("targetRunId", target)
            .header(HttpHeaders.AUTHORIZATION, TestJwt.bearer(token)));
  }

  @Test
  void comparesStoredRunsForAdmins() throws Exception {
    compare(TestJwt.admin(), "run-old", "run-new")
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.base.runId").value("run-old"))
        .andExpect(jsonPath("$.target.runId").value("run-new"))
        .andExpect(jsonPath("$.metrics.resultEquivalenceRate.delta").value(0.5))
        .andExpect(jsonPath("$.metrics.resultEquivalenceRate.trend").value("IMPROVED"))
        .andExpect(jsonPath("$.changes.IMPROVED").value(1))
        .andExpect(jsonPath("$.changes.UNCHANGED").value(1))
        .andExpect(jsonPath("$.cases[1].caseId").value("case-1"))
        .andExpect(jsonPath("$.cases[1].change").value("IMPROVED"))
        .andExpect(jsonPath("$.sameContext.model").value(false));
  }

  @Test
  void rejectsUnfinishedMissingOrForbiddenComparisons() throws Exception {
    compare(TestJwt.admin(), "run-old", "run-busy")
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.error.code").value("INVALID_REQUEST"));
    compare(TestJwt.admin(), "run-old", "run-missing")
        .andExpect(status().isNotFound())
        .andExpect(jsonPath("$.error.code").value("RESOURCE_NOT_FOUND"));
    mvc.perform(
            get("/api/v1/evaluation/runs/compare")
                .param("baseRunId", "run-old")
                .header(HttpHeaders.AUTHORIZATION, TestJwt.bearer(TestJwt.admin())))
        .andExpect(status().isBadRequest());
    compare(TestJwt.analyst(), "run-old", "run-new").andExpect(status().isForbidden());
  }
}
