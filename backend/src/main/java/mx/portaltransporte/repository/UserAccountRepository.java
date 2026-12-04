package mx.portaltransporte.repository;

import jakarta.persistence.LockModeType;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import mx.portaltransporte.domain.UserAccount;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;

// Actor: sistema, ADMINISTRADOR y usuarios que inician sesión.
public interface UserAccountRepository extends JpaRepository<UserAccount, UUID> {
  Optional<UserAccount> findByUsername(String username);
  Optional<UserAccount> findByEmailLookup(String emailLookup);
  List<UserAccount> findTop20ByUsernameContainingIgnoreCase(String fragment);
  long countByRolesName(String name);
  List<UserAccount> findByRolesNameOrderByUsernameAsc(String name);

  @Lock(LockModeType.PESSIMISTIC_WRITE)
  Optional<UserAccount> findForLoginByUsername(String username);

  @Lock(LockModeType.PESSIMISTIC_WRITE)
  Optional<UserAccount> findForLoginByEmailLookup(String emailLookup);

  @Lock(LockModeType.PESSIMISTIC_WRITE)
  Optional<UserAccount> findByLoginChallengeHash(String loginChallengeHash);

  @Lock(LockModeType.PESSIMISTIC_WRITE)
  @Query("select u from UserAccount u where u.id = :id")
  Optional<UserAccount> findForAssignment(UUID id);
}
