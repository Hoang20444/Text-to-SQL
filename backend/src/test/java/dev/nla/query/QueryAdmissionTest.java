package dev.nla.query;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dev.nla.common.ApiException;
import org.junit.jupiter.api.Test;
import org.springframework.mock.env.MockEnvironment;

/** T-6.3.1: bounded admission without a waiting queue. */
class QueryAdmissionTest {
  private static QueryAdmission admission(String limit) {
    return new QueryAdmission(
        new MockEnvironment().withProperty("NLA_QUERY_MAX_CONCURRENT", limit));
  }

  @Test
  void refusesOverTheLimitAndAdmitsAgainAfterRelease() {
    var admission = admission("2");
    var first = admission.enter();
    var second = admission.enter();
    assertThatThrownBy(admission::enter)
        .isInstanceOf(ApiException.class)
        .satisfies(e -> assertThat(((ApiException) e).code).isEqualTo("QUERY_BUSY"));
    first.close();
    admission.enter().close();
    second.close();
    assertThat(admission.available()).isEqualTo(2);
  }

  @Test
  void aLeaseIsReturnedOnlyOnce() {
    var admission = admission("1");
    var lease = admission.enter();
    lease.close();
    lease.close();
    assertThat(admission.available()).isEqualTo(1);
  }

  @Test
  void anInterruptedRequestIsStoppedBeforeTakingAPermit() {
    var admission = admission("1");
    Thread.currentThread().interrupt();
    try {
      assertThatThrownBy(admission::enter)
          .satisfies(e -> assertThat(((ApiException) e).code).isEqualTo("QUERY_TIMEOUT"));
    } finally {
      Thread.interrupted();
    }
    assertThat(admission.available()).isEqualTo(1);
  }

  @Test
  void rejectsInvalidLimits() {
    for (String bad : new String[] {"0", "65", "abc"})
      assertThatThrownBy(() -> admission(bad)).isInstanceOf(IllegalStateException.class);
  }
}
