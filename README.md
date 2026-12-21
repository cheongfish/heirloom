# Heirloom

[English](README.en.md)

AI 에이전트가 만든 변경을 머지하기 전에 그 변경이 지나는 코드 경로를 내가 이해했는지 확인하는 플러그인입니다. 에이전트가 변경 전후와 코드 흐름을 도식과 단계별 설명으로 보여 주면 나는 단계마다 이해했는지 판정합니다.

## 사용 예시

`에이전트가 "5만 원 이상 무료 배송" 규칙을 고쳤습니다. 리뷰와 테스트는 다 통과했는데 이 변경이 어디를 어떻게 바꿨는지는 아직 모릅니다.`


![](docs/assets/heirloom-demo.gif)

## 적용 범위

### 추천하는 작업

규칙이나 흐름이 바뀌는 로직입니다.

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

[Superpowers](https://github.com/obra/superpowers) 같은 SDLC 도구로 구현과 리뷰를 끝낸 작업을 넘겨받도록 만들었습니다. 스펙 없이 채팅으로 맡긴 작업은 에이전트가 push나 PR을 만들기 전에 인계합니다.

```mermaid
flowchart LR
  subgraph SDLC["SDLC 도구 (예: Superpowers)"]
    A[스펙] --> B[계획] --> C[구현] --> R[최종 리뷰]
  end
  F[채팅으로 맡긴 작업] -->|push·PR 전에 인계| H
  R -->|인계| H[대시보드<br/>수정 전·후와 코드 흐름 설명]
  H --> J{단계별 판정<br/>사람}
  J -->|질문 있음| Q[에이전트가 설명을 고침]
  Q -->|다시 인계| H
  J -->|되돌림| X[에이전트가 코드를 고침]
  X -->|다시 인계| H
  J -->|모두 이해함| P[서명 후 PR<br/>+ 결정 기록]
  P -->|머지 후| D[다음 작업이 결정 기록을 먼저 읽음]
  D --> SDLC
```

## 설치

쓰고 있는 에이전트(Claude Code, Codex, Antigravity CLI, Cursor CLI)에 아래 프롬프트를 붙여 넣으세요.

```text
https://raw.githubusercontent.com/cheongfish/heirloom/main/docs/agent/install.md 를 읽고 지금 이 에이전트에 Heirloom을 설치하고 확인해 줘.
내가 직접 해야 하는 일은 마지막에 알려 줘.
```

Node 20 이상과 git이 필요하고 PR을 만들려면 `gh`(GitHub)나 `glab`(GitLab)도 있어야 합니다.

<details>
<summary>직접 설치하기</summary>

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

</details>

설정 변경과 문제 해결 방법은 에이전트가 읽을 수 있게 [`docs/agent/`](docs/agent/README.md)에 영어로 정리해 두었습니다.

## 저장 위치

- 작업 상태, 설명, 판정은 내 컴퓨터의 `~/.heirloom/`에만 남고 어디로도 보내지 않습니다.
- 저장소에는 내가 "저장소에 계속 유지"를 고른 결정 기록만 `.heirloom/decisions/`에 커밋됩니다.
- 대시보드 서버는 인계가 있을 때만 `127.0.0.1:17380`에서 뜨며 포트는 `~/.heirloom/config.json`의 `dashboard.port`로 바꿀 수 있습니다([설정 참고](docs/agent/configuration.md)).

## 라이선스
[Apache License 2.0](LICENSE)

[SEED Design](https://github.com/daangn/seed-design)
