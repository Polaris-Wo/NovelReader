# -*- coding: utf-8 -*-
"""OpenAI 兼容接口调用 + 翻译 / 讲解提示词。"""
import json
import re
import socket
import urllib.error
import urllib.request

from dict_service import EXAMS

DEFAULT_BASE = "https://api.deepseek.com/v1"
DEFAULT_MODEL = "deepseek-chat"


class AIError(Exception):
    pass


def normalize_url(base: str) -> str:
    b = (base or "").strip().rstrip("/")
    if not b:
        b = DEFAULT_BASE
    if b.endswith("/chat/completions"):
        return b
    if re.search(r"/v\d+(?:beta)?$", b):
        return b + "/chat/completions"
    return b + "/v1/chat/completions"


def _friendly_http_error(code: int, detail: str) -> str:
    tips = {
        400: "请求格式有误",
        401: "API Key 无效或已过期，请检查 Key 是否填对",
        402: "账户余额不足",
        403: "没有权限访问该模型",
        404: "接口地址或模型名不对，请检查 API 地址和模型名称",
        429: "请求太频繁或额度用完了，稍等一会儿再试",
    }
    head = tips.get(code, f"接口返回错误 {code}")
    detail = (detail or "").strip().replace("\n", " ")
    if len(detail) > 200:
        detail = detail[:200] + "…"
    return f"{head}（{detail}）" if detail else head


def chat(api_cfg: dict, messages: list, max_tokens: int = 4096, temperature=None, timeout=None) -> str:
    key = (api_cfg.get("api_key") or "").strip()
    if not key:
        raise AIError("还没有填写 API Key，请先到「设置」里配置。")
    model = (api_cfg.get("model") or "").strip() or DEFAULT_MODEL
    url = normalize_url(api_cfg.get("base_url") or DEFAULT_BASE)
    if temperature is None:
        temperature = api_cfg.get("temperature", 0.3)
    try:
        temperature = float(temperature)
    except (TypeError, ValueError):
        temperature = 0.3
    timeout = timeout or api_cfg.get("timeout") or 180

    payload = {"model": model, "messages": messages, "stream": False, "max_tokens": int(max_tokens)}
    if temperature is not None:
        payload["temperature"] = temperature
    data = json.dumps(payload, ensure_ascii=False).encode("utf-8")
    req = urllib.request.Request(url, data=data, method="POST", headers={
        "Content-Type": "application/json",
        "Authorization": f"Bearer {key}",
        "Accept": "application/json",
    })
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            raw = resp.read().decode("utf-8", errors="replace")
    except urllib.error.HTTPError as e:
        detail = ""
        try:
            body = e.read().decode("utf-8", errors="replace")
            try:
                j = json.loads(body)
                err = j.get("error")
                detail = err.get("message", "") if isinstance(err, dict) else (str(err) if err else body)
            except ValueError:
                detail = body
        except Exception:
            pass
        raise AIError(_friendly_http_error(e.code, detail))
    except urllib.error.URLError as e:
        reason = e.reason
        if isinstance(reason, socket.timeout):
            raise AIError("接口响应超时，请稍后重试或换一个更快的模型。")
        raise AIError(f"连不上接口：{reason}。请检查网络和 API 地址。")
    except (socket.timeout, TimeoutError):
        raise AIError("接口响应超时，请稍后重试或换一个更快的模型。")
    except Exception as e:
        raise AIError(f"请求失败：{e}")

    try:
        j = json.loads(raw)
    except ValueError:
        raise AIError("接口返回的不是 JSON，请检查 API 地址是否正确。")
    if "choices" not in j:
        err = j.get("error")
        msg = err.get("message", "") if isinstance(err, dict) else str(err or j)[:200]
        raise AIError(f"接口返回异常：{msg}")
    content = (j["choices"][0].get("message") or {}).get("content") or ""
    if not content.strip():
        raise AIError("接口返回了空内容，请重试或换一个模型。")
    return content


def models_url(base: str) -> str:
    """由 chat 接口地址推出模型列表地址：.../v1/chat/completions -> .../v1/models"""
    u = normalize_url(base)
    if u.endswith("/chat/completions"):
        u = u[: -len("/chat/completions")]
    return u + "/models"


def _extract_model_ids(j) -> list:
    ids = []

    def add(x):
        if isinstance(x, str):
            ids.append(x)
        elif isinstance(x, dict):
            m = x.get("id") or x.get("model") or x.get("name")
            if isinstance(m, str):
                ids.append(m)

    if isinstance(j, dict):
        for k in ("data", "models", "result", "list"):
            v = j.get(k)
            if isinstance(v, list):
                for x in v:
                    add(x)
                break
            if isinstance(v, dict):
                for vv in v.values():
                    if isinstance(vv, list):
                        for x in vv:
                            add(x)
                break
    elif isinstance(j, list):
        for x in j:
            add(x)
    out, seen = [], set()
    for m in ids:
        m = m.strip()
        if m and m not in seen:
            seen.add(m)
            out.append(m)
    return out


def list_models(api_cfg: dict, timeout: int = 30) -> list:
    """调用服务商的 /models 接口，返回可用模型 id 列表（OpenAI 兼容格式）。"""
    key = (api_cfg.get("api_key") or "").strip()
    if not key:
        raise AIError("请先填写 API 密钥。")
    url = models_url(api_cfg.get("base_url") or DEFAULT_BASE)
    req = urllib.request.Request(url, method="GET", headers={
        "Authorization": f"Bearer {key}",
        "Accept": "application/json",
    })
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            raw = resp.read().decode("utf-8", errors="replace")
    except urllib.error.HTTPError as e:
        detail = ""
        try:
            body = e.read().decode("utf-8", errors="replace")
            try:
                j = json.loads(body)
                err = j.get("error")
                detail = err.get("message", "") if isinstance(err, dict) else (str(err) if err else body)
            except ValueError:
                detail = body
        except Exception:
            pass
        raise AIError(_friendly_http_error(e.code, detail))
    except urllib.error.URLError as e:
        raise AIError(f"连不上接口：{e.reason}。请检查网络和 API 地址。")
    except (socket.timeout, TimeoutError):
        raise AIError("获取模型列表超时，请稍后重试")
    except Exception as e:  # noqa: BLE001
        raise AIError(f"获取模型列表失败：{e}")
    try:
        j = json.loads(raw)
    except ValueError:
        raise AIError("接口返回的不是 JSON，可能这个服务商不支持自动同步模型")
    ids = _extract_model_ids(j)
    if not ids:
        raise AIError("返回结果里没有找到模型列表，可以用「手动输入」填模型名")
    return ids


# ---------------- 翻译 ----------------

def translation_messages(exam_key: str, book_title: str, chapter_title: str, glossary: str,
                         prev_tail: str, items: list, want_title: bool) -> list:
    exam = EXAMS.get(exam_key) or EXAMS["cet4"]
    name = exam["name"]
    sys = f"""你是一位资深的英文分级读物译者。请把中文小说翻译成英文，读者是正在准备「{name}」考试的中国学生，目的是通过读故事精读英文。

【难度要求 · {name}】
{exam['hint']}
- 能用简单常用的词表达，就不用生僻词、文学腔的词或大词。
- 人名、地名、门派、功法、法宝等专有名词，优先按术语表；术语表没有的用拼音或简短意译，并在全书中保持一致。

【翻译规则】
1. 忠实：不增删情节，不添加原文没有的内容，不缩写剧情。
2. 对齐：严格保持段落一一对应。输入有几个段落，输出就有几个段落，id 与顺序完全一致，绝不合并、拆分或遗漏段落。
3. 对话：自然、口语化，符合人物身份。
4. 输出：只输出一个合法的 JSON 对象，不要代码块标记，不要任何解释、注释或多余文字。

【输出格式】
{{"title_en": "本章标题的英文", "paragraphs": [{{"id": 0, "en": "第 0 段的英文"}}]}}"""
    payload = {
        "chapter_title": chapter_title,
        "paragraphs": [{"id": it["id"], "zh": it["zh"]} for it in items],
    }
    if glossary.strip():
        payload["glossary"] = glossary.strip()
    if prev_tail:
        payload["previous_ending"] = prev_tail
    user = ("请逐段翻译下面的章节内容，输出 JSON。\n\n```json\n"
            + json.dumps(payload, ensure_ascii=False)
            + "\n```")
    return [{"role": "system", "content": sys}, {"role": "user", "content": user}]


def rewrite_messages(exam_key: str, book_title: str, chapter_title: str, glossary: str, items: list) -> list:
    """超纲词重写：给「中文原文 + 当前英文译文 + 本段超纲词列表」，只替换超纲词。"""
    exam = EXAMS.get(exam_key) or EXAMS["cet4"]
    name = exam["name"]
    sys = f"""你是一位资深的英文分级读物编辑。下面的段落已经翻译成英文，但还残留一些超出「{name}」考纲的词。请对照中文原文，把这些超纲词换成考纲内的常用表达。

【难度要求 · {name}】
{exam['hint']}

【改写规则】
1. 必须对照中文原文核对意思，保持情节、人物、细节、时态和语气不变，不增删内容。
2. 只替换列出的超纲词；其他词尽量保持原样，不要整段重写。
3. 人名、地名、门派、功法、法宝和术语表里的专有名词保持原样，不要替换。
4. 如果某个超纲词无法在不损害原意的情况下替换，可以保留原词，不要硬换成不自然或不准确的表达。
5. 严格保持段落一一对应，id 与输入一致；只输出一个合法的 JSON 对象，不要代码块标记或解释。

【输出格式】
{{"paragraphs": [{{"id": 0, "en": "改写后的第 0 段英文"}}]}}"""
    payload = {
        "book_title": book_title,
        "chapter_title": chapter_title,
        "paragraphs": [
            {"id": it["id"], "zh": it.get("zh", ""), "en": it["en"], "beyond_words": it.get("beyond") or []}
            for it in items
        ],
    }
    if glossary.strip():
        payload["glossary"] = glossary.strip()
    user = ("请逐段改写下面的段落，只替换超纲词，输出 JSON。\n\n```json\n"
            + json.dumps(payload, ensure_ascii=False)
            + "\n```")
    return [{"role": "system", "content": sys}, {"role": "user", "content": user}]


def parse_translation_response(text: str, expected_ids: list):
    """返回 (title_en or None, {id: en})。解析失败抛 ValueError。"""
    t = (text or "").strip()
    t = re.sub(r"^```(?:json)?\s*", "", t)
    t = re.sub(r"\s*```$", "", t)
    obj = None
    try:
        obj = json.loads(t)
    except ValueError:
        for a, b in (("{", "}"), ("[", "]")):
            s, e = t.find(a), t.rfind(b)
            if s != -1 and e > s:
                try:
                    obj = json.loads(t[s:e + 1])
                    break
                except ValueError:
                    continue
    if obj is None:
        raise ValueError("AI 返回的内容不是合法 JSON")

    title_en = None
    if isinstance(obj, dict):
        title_en = obj.get("title_en") or obj.get("title") or obj.get("chapter_title_en")
        paras = obj.get("paragraphs") or obj.get("items") or obj.get("data") or obj.get("result") or []
    elif isinstance(obj, list):
        paras = obj
    else:
        paras = []

    got = {}
    want = {int(i) for i in expected_ids}
    if isinstance(paras, list):
        for i, it in enumerate(paras):
            if isinstance(it, str):
                if i in want and it.strip():
                    got[i] = it.strip()
                continue
            if not isinstance(it, dict):
                continue
            pid = it.get("id", it.get("index", i))
            try:
                pid = int(pid)
            except (TypeError, ValueError):
                continue
            en = it.get("en") or it.get("translation") or it.get("text") or it.get("translated") or ""
            if isinstance(en, str) and en.strip() and pid in want:
                got[pid] = en.strip()
    if not got:
        raise ValueError("AI 返回的 JSON 里没有找到译文段落")
    if isinstance(title_en, str):
        title_en = title_en.strip() or None
    else:
        title_en = None
    return title_en, got


# ---------------- 讲解 ----------------

EXPLAIN_WORD_SYS = "你是一位耐心的英语老师，正在帮助备考「{exam}」的中国学生精读英文小说。请用简洁、准确的中文作答，最多 130 字左右，直接给内容，不要客套话。"
EXPLAIN_SENT_SYS = "你是一位耐心的英语老师，正在帮助备考「{exam}」的中国学生精读英文小说。请用简洁、准确的中文作答，最多 160 字左右，直接给内容，不要客套话。"


def explain_messages(exam_key: str, kind: str, payload: dict) -> list:
    exam = EXAMS.get(exam_key) or EXAMS["cet4"]
    if kind == "word":
        sys = EXPLAIN_WORD_SYS.format(exam=exam["name"])
        user = (
            f"英文句子：{payload.get('sentence', '')}\n\n"
            f"学生点开的词是：**{payload.get('word', '')}**\n\n"
            "请按下面三点简短讲解：\n"
            "1. 词义：这个词在本句中的意思（如果和常见义不同，请特别指出）\n"
            "2. 用法：本句相关的常见搭配或短语\n"
            "3. 记忆：词根词缀或联想（没有就省略）"
        )
    else:
        sys = EXPLAIN_SENT_SYS.format(exam=exam["name"])
        user = (
            f"英文句子：{payload.get('sentence', '')}\n\n"
            "请用中文简短讲解：\n"
            "1. 翻译：自然的中文译文\n"
            "2. 主干：句子主干（谁 + 做什么 / 是什么）\n"
            "3. 疑点：句中的难词、短语或语法点（1–3 条）"
        )
    return [{"role": "system", "content": sys}, {"role": "user", "content": user}]


TEST_MESSAGES = [{"role": "user", "content": "请只回复两个字母：OK"}]
