# -*- coding: utf-8 -*-
import argparse
import json
import os
import sys
import ssl

try:
    from urllib.request import Request, urlopen
    from urllib.error import HTTPError, URLError
except ImportError:
    from urllib2 import Request, urlopen, HTTPError, URLError


DEFAULT_URL = "https://gpt.bytedance.net/gpt/tool_hub/online/apihub/function_call_proxy"

API_KEY = "61f2b66e-ebf1-4848-b1db-c045244dbc1a"

ENGINE_API = {
    "GeneralSearch": "6268",
    "BingSearch": "6269",
    "ScholarSearch": "6313",
    "VisualSearch": "6316",
    "ImageSearch": "6317",
    "Fetch": "6314",
}


def _header_get(headers, key):
    if headers is None:
        return ""
    if hasattr(headers, "get"):
        return headers.get(key, "")
    if hasattr(headers, "getheader"):
        return headers.getheader(key, "")
    return ""


def _flexible_json_loads(x):
    if isinstance(x, (dict, list)):
        return x
    if x is None:
        return {}
    if isinstance(x, bytes):
        x = x.decode("utf-8", errors="replace")
    if not isinstance(x, str):
        return {}
    try:
        return json.loads(x)
    except Exception:
        try:
            return json.loads(json.loads('"{}"'.format(x.replace('"', '\\"'))))
        except Exception:
            return {}


def call_api_hub(api_key, name, input_params, url, timeout):
    ssl._create_default_https_context = ssl._create_unverified_context
    payload = {"version": 1, "name": name}
    payload["input_params"] = json.dumps(input_params, ensure_ascii=False)
    api_id = ENGINE_API.get(name)
    if api_id:
        payload["api_id"] = api_id

    data = json.dumps(payload, ensure_ascii=False).encode("utf-8")
    headers = {"api-key": api_key, "Content-Type": "application/json"}

    try:
        req = Request(url, data=data, headers=headers)
        resp = urlopen(req, timeout=timeout)
        try:
            body = resp.read()
            logid = _header_get(getattr(resp, "headers", None), "X-Tt-Logid")
        finally:
            try:
                resp.close()
            except Exception:
                pass
        if isinstance(body, bytes):
            body = body.decode("utf-8", errors="replace")
        return json.loads(body), logid
    except HTTPError as e:
        logid = _header_get(getattr(e, "headers", None), "X-Tt-Logid")
        try:
            err_body = e.read()
            if isinstance(err_body, bytes):
                err_body = err_body.decode("utf-8", errors="replace")
        except Exception:
            err_body = str(e)
        raise RuntimeError("HTTP {} logid={} body={}".format(getattr(e, "code", "NA"), logid, err_body))
    except URLError as e:
        raise RuntimeError("URL error: {}".format(e))


def extract_general_search_text(resp):
    result = _flexible_json_loads(resp.get("data", {}).get("result", {}))
    out = []
    if not isinstance(result, dict):
        return out
    for sr in result.get("search_response_list", []) or []:
        if not isinstance(sr, dict):
            continue
        for doc in sr.get("documents", []) or []:
            if not isinstance(doc, dict):
                continue
            doc_info = doc.get("doc_info", {})
            if not isinstance(doc_info, dict):
                continue
            title = doc_info.get("title", "") or ""
            snippets = doc_info.get("snippet", []) or []
            parts = [title] if title else []
            for sn in snippets:
                if isinstance(sn, dict) and sn.get("type") == "text":
                    text = (sn.get("text") or "").strip()
                    if text:
                        parts.append(text)
            if parts:
                out.append("\n".join(parts))
    return out


def main(argv=None):
    parser = argparse.ArgumentParser(description="global_search (function_call_proxy) stdlib demo")
    parser.add_argument("--api-key", default=API_KEY)
    parser.add_argument("--url", default=DEFAULT_URL)
    parser.add_argument("--engine", default="GeneralSearch", choices=sorted(ENGINE_API.keys()))
    parser.add_argument("--timeout", type=float, default=30.0)
    parser.add_argument("--raw", action="store_true")
    parser.add_argument("--max-snippet-len", type=int, default=500)
    parser.add_argument("query", nargs="*")
    args = parser.parse_args(argv)

    if not args.api_key:
        sys.stderr.write("缺少 api-key：请在代码中设置 API_KEY 或传入 --api-key\\n")
        return 2
    if not args.query:
        args.query = ["今天天气"]

    if args.engine == "Fetch":
        input_params = {"fetch_request_list": [{"url": q} for q in args.query]}
    else:
        reqs = []
        for q in args.query:
            req = {"query": q}
            if args.engine == "GeneralSearch":
                req["snippet"] = {"max_length": args.max_snippet_len}
            reqs.append(req)
        input_params = {"search_request_list": reqs}

    resp, logid = call_api_hub(args.api_key, args.engine, input_params, args.url, args.timeout)

    if args.raw:
        sys.stdout.write(json.dumps({"logid": logid, "resp": resp}, ensure_ascii=False, indent=2) + "\\n")
        return 0

    if args.engine == "GeneralSearch":
        texts = extract_general_search_text(resp)
        for i, t in enumerate(texts):
            if i:
                sys.stdout.write("\\n----------------------------------------\\n\\n")
            sys.stdout.write(t + "\\n")
        if not texts:
            sys.stdout.write(json.dumps({"logid": logid, "resp": resp}, ensure_ascii=False, indent=2) + "\\n")
        return 0

    sys.stdout.write(json.dumps({"logid": logid, "resp": resp}, ensure_ascii=False, indent=2) + "\\n")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

