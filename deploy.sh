#!/usr/bin/env bash
# SuRT 웹앱 Docker 배포 스크립트
#
#   ./deploy.sh            빌드(테스트 포함) 후 실행/재배포
#   ./deploy.sh down       중지 및 컨테이너 삭제
#   ./deploy.sh logs       로그 보기
#   ./deploy.sh status     상태 확인
#
# 설정은 .env 파일 (없으면 local 모드). 처음이면: cp .env.example .env
#   DEPLOY_MODE=npm   → Nginx Proxy Manager 뒤 실제 도메인 (NPM_NETWORK, PUBLIC_URL)
#   DEPLOY_MODE=local → 이 PC 포트 공개, LAN http 접속 (SURT_PORT, 기본 8080)
set -euo pipefail
cd "$(dirname "$0")"

die() {
  echo "오류: $*" >&2
  exit 1
}

if [[ -f .env ]]; then
  set -a
  # shellcheck disable=SC1091
  source <(tr -d '\r' < .env)
  set +a
fi

DEPLOY_MODE="${DEPLOY_MODE:-local}"
export SURT_PORT="${SURT_PORT:-8080}"

case "$DEPLOY_MODE" in
  local) export COMPOSE_FILE="compose.yaml:compose.local.yaml" ;;
  npm)   export COMPOSE_FILE="compose.yaml:compose.npm.yaml" ;;
  *)     die "DEPLOY_MODE는 local 또는 npm 이어야 합니다 (현재: $DEPLOY_MODE)" ;;
esac
# Windows(Git Bash)의 docker compose는 파일 구분자로 ';' 를 씀
if [[ "${OSTYPE:-}" == msys* || "${OSTYPE:-}" == cygwin* ]]; then
  export COMPOSE_PATH_SEPARATOR=":"
fi

command -v docker >/dev/null 2>&1 || die "docker가 설치되어 있지 않습니다."
docker compose version >/dev/null 2>&1 || die "docker compose(v2)를 사용할 수 없습니다."
docker info >/dev/null 2>&1 || die "Docker 데몬이 실행 중이 아닙니다."

# 같은 네트워크의 태블릿이 접속할 PC의 IP 주소 (최대한 추정)
lan_ips() {
  if hostname -I >/dev/null 2>&1; then
    hostname -I | tr ' ' '\n'
  elif ipconfig getifaddr en0 >/dev/null 2>&1; then
    ipconfig getifaddr en0
  elif command -v ipconfig >/dev/null 2>&1; then
    ipconfig | grep -E 'IPv4' | sed -E 's/.*: *//' | tr -d '\r'
  fi | grep -E '^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+$' | grep -vE '^(127\.|172\.(1[6-9]|2[0-9]|3[01])\.)' || true
}

# 컨테이너 안에서 nginx 응답 확인 (모드와 무관)
wait_ready() {
  for _ in $(seq 1 30); do
    if docker compose exec -T surt wget -q --spider http://127.0.0.1/ >/dev/null 2>&1; then
      return 0
    fi
    sleep 1
  done
  return 1
}

print_local() {
  echo "  이 PC:   http://localhost:${SURT_PORT}/"
  for ip in $(lan_ips); do
    echo "  태블릿:  http://${ip}:${SURT_PORT}/"
  done
  echo
  echo "  ※ 태블릿은 항상 같은 주소로 접속하세요 (데이터·보정값이 주소별로 따로 저장됨)."
  echo "  ※ 방화벽에서 ${SURT_PORT} 포트 인바운드를 허용해야 할 수 있습니다."
}

print_npm() {
  local domain="${PUBLIC_URL:-}"
  domain="${domain#*://}"
  domain="${domain%%/*}"
  cat <<MSG
  Nginx Proxy Manager → Proxy Hosts → Add Proxy Host
    Domain Names          : ${domain:-<도메인>}
    Scheme / Hostname / Port : http / surt / 80
    Cache Assets          : 끔 (sw.js 등 갱신이 막힐 수 있음)
    Block Common Exploits : 켜도 됨
    SSL                   : Let's Encrypt 인증서, Force SSL 켬
MSG
  if [[ -n "${PUBLIC_URL:-}" ]] && command -v curl >/dev/null 2>&1; then
    echo
    if curl -fsS -o /dev/null --max-time 10 "$PUBLIC_URL"; then
      echo "  ✔ 공개 주소 응답 확인: $PUBLIC_URL"
    else
      echo "  ⚠ 공개 주소가 아직 응답하지 않습니다: $PUBLIC_URL (NPM 설정·DNS 확인)"
    fi
  fi
}

case "${1:-up}" in
  up)
    if [[ "$DEPLOY_MODE" == npm ]]; then
      [[ -n "${NPM_NETWORK:-}" ]] || die ".env에 NPM_NETWORK를 지정하세요 (확인: docker network ls)"
      docker network inspect "$NPM_NETWORK" >/dev/null 2>&1 ||
        die "Docker 네트워크 '$NPM_NETWORK'가 없습니다. NPM 컨테이너가 연결된 네트워크 이름을 확인하세요: docker network ls"
    fi
    echo "▶ [$DEPLOY_MODE] 빌드(단위 테스트 포함) 및 배포 중..."
    docker compose up -d --build --remove-orphans
    echo "▶ 응답 확인 중..."
    wait_ready || die "서버가 응답하지 않습니다. ./deploy.sh logs 로 확인하세요."
    echo
    echo "✔ 배포 완료 ($DEPLOY_MODE 모드)"
    if [[ "$DEPLOY_MODE" == npm ]]; then print_npm; else print_local; fi
    ;;
  down)
    docker compose down
    ;;
  logs)
    docker compose logs -f --tail=100
    ;;
  status)
    docker compose ps
    ;;
  *)
    die "사용법: $0 [up|down|logs|status]"
    ;;
esac
