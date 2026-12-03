# Heirloom

[English](README.en.md)

AI 에이전트가 만든 변경을 머지하기 전에, 그 변경이 지나는 코드 경로를 내가 이해했는지 확인하는 플러그인입니다. 에이전트가 변경 전후와 코드 흐름을 도식과 단계별 설명으로 보여 주고 나는 단계마다 이해했는지 판정합니다.

## 사용 예시

에이전트가 "5만 원 이상 무료 배송" 규칙을 고쳤습니다. 리뷰와 테스트는 모두 통과했지만 이 변경이 정확히 어디를 어떻게 바꿨는지는 아직 모릅니다.

1. Heirloom 대시보드의 `수정 전·후` 탭이 49,999원, 50,000원, 50,001원 주문의 배송비를 `수정 전`과 `수정 후`로 나눠 보여 줍니다. `수정 후`를 누르면 정확히 50,000원인 주문만 3,000원에서 무료 배송으로 바뀐 칸이 강조됩니다.
2. 표의 행을 고르면 `주문 확정 → 배송비 계산 → 무료 배송 판단 → 결제 금액 합산` 중 그 동작을 만든 함수의 코드가 옆에 나옵니다. `수정 전`은 바뀌기 전 코드, `수정 후`는 바뀐 코드이고 달라진 글자가 강조됩니다. 이 코드는 Heirloom이 저장소에서 그대로 잘라 온 것이라 에이전트가 옮겨 적다 틀릴 일이 없습니다.
3. `이해 점검` 탭에서는 기능 하나마다 수정 전과 수정 후를 설명합니다. 하나씩 읽고 `이해함`, `질문 있음`, `되돌림` 중 하나를 고릅니다. 질문을 보내면 에이전트가 설명을 고쳐 다시 인계하고 이미 이해한 단계는 다시 묻지 않습니다.
4. 어느 설명 단계에도 속하지 않은 바뀐 줄(예: 슬쩍 지운 로그 한 줄)은 "설명되지 않은 변경"으로 뒤에 따로 보여 주고 하나씩 확인합니다.
5. "정확히 5만 원도 무료 배송"을 앞으로도 지킬 기준으로 남기면 결정 기록으로 저장소에 남습니다. 다음 작업에서 에이전트는 이 코드를 고치기 전에 기록을 읽습니다. 기준을 잠그는 테스트가 사라지거나 실패하면 유지할지 사람에게 묻습니다.

![Heirloom 데모. 터미널에서 "5만 원 이상 무료 배송" 기획서를 보고 Claude Code에서 pstack으로 구현을 맡깁니다. 에이전트가 테스트와 코드를 고친 뒤 prepare-handoff로 인계하면 대시보드에서 배송비의 수정 전과 수정 후, 그 동작을 만든 코드를 보고 이해 점검 두 단계를 이해함으로 판정해 서명하고 대시보드를 닫습니다. 터미널에서는 승인을 기다리던 에이전트가 apply-approval을 시작합니다.](docs/assets/heirloom-demo.gif)

## 적용 범위

### 추천하는 작업

규칙이나 흐름이 바뀌는 로직입니다. 내가 책임지고 머지해야 하는데 한 줄씩 읽을 시간은 없을 때 씁니다.

- 가격과 할인 계산
- 경계값과 검증 규칙
- 권한, 상태 전이
- 데이터 변환

### 권하지 않는 작업

- UI와 스타일
- 인프라와 배포 설정
- 수십 개 파일에 걸친 대규모 변경
- 읽는 편이 더 빠른 한 줄 수정

### 작업 흐름 속 위치

[Superpowers](https://github.com/obra/superpowers) 같은 SDLC 도구가 구현과 리뷰를 끝낸 뒤에 인계를 받도록 만들었고, 채팅으로만 일해도 쓸 수 있습니다.

## 설치

Node 20 이상과 git이 필요합니다. PR을 만들려면 `gh`(GitHub)나 `glab`(GitLab)도 필요합니다.

```text
# Claude Code
/plugin marketplace add cheongfish/heirloom#release
/plugin install heirloom@heirloom
```

```sh
# Codex (설치 뒤 Codex 세션의 /hooks에서 Heirloom 훅을 신뢰)
codex plugin marketplace add cheongfish/heirloom@release
codex plugin add heirloom@heirloom
```

```sh
# Antigravity CLI
git clone -b release https://github.com/cheongfish/heirloom ~/tools/heirloom
agy plugin install ~/tools/heirloom
```

```sh
# Cursor CLI (CLI만 지원, 세션이 끝날 때 인계 알림 없음. 세션마다 플러그인 폴더를 지정)
git clone -b release https://github.com/cheongfish/heirloom ~/tools/heirloom
agent --plugin-dir ~/tools/heirloom
```

설치를 확인하고 설정을 바꾸고 문제를 해결하는 방법은 에이전트가 읽도록 [`docs/agent/`](docs/agent/README.md)에 영어로 정리해 두었습니다. 에이전트에게 이렇게 맡기면 됩니다.

> https://github.com/cheongfish/heirloom/blob/main/docs/agent/README.md 를 읽고 이 머신에 Heirloom을 설치하고 확인해 줘.

## 저장 위치

- 작업 상태, 설명, 판정은 내 컴퓨터의 `~/.heirloom/`에만 남고 어디로도 보내지 않습니다.
- 저장소에는 내가 "저장소에 계속 유지"를 고른 결정 기록만 `.heirloom/decisions/`에 커밋됩니다.
- 대시보드 서버는 인계가 있을 때만 `127.0.0.1:17380`에서 뜹니다. 포트는 `~/.heirloom/config.json`의 `dashboard.port`로 바꿀 수 있습니다([설정](docs/agent/configuration.md)).

## 라이선스

Heirloom은 [Apache License 2.0](LICENSE)으로 배포합니다.

대시보드에는 고정 버전의 [SEED Design](https://github.com/daangn/seed-design) CSS(Apache-2.0)가 들어 있으며 `LICENSE`와 `NOTICE`는 `skills/using-heirloom/dashboard/vendor/seed-design/`에 있습니다.
