#!/bin/sh
# Regression suite: lexer, parser, semantic errors, run oracles, and asm cost.
# Run from the repository root: sh tests/lex/check.sh
set -u
cd "$(dirname "$0")/../.." || exit 1

if [ ! -x ./trace ]; then
    echo "missing ./trace; build it first" >&2
    exit 1
fi

fail=0

check_ok() {
    src=$1
    exp=$2
    got=$(mktemp)
    err=$(mktemp)
    ./trace --tokens "$src" >"$got" 2>"$err"
    status=$?
    if [ "$status" -ne 0 ]; then
        echo "FAIL $src exit $status"
        cat "$err"
        fail=1
    elif [ -s "$err" ]; then
        echo "FAIL $src unexpected diagnostic"
        cat "$err"
        fail=1
    elif ! diff -u "$exp" "$got"; then
        echo "FAIL $src stdout"
        fail=1
    else
        echo "ok   $src"
    fi
    rm -f "$got" "$err"
}

check_err() {
    src=$1
    exp=$2
    errf=$3
    got=$(mktemp)
    err=$(mktemp)
    ./trace --tokens "$src" >"$got" 2>"$err"
    status=$?
    if [ "$status" -eq 0 ]; then
        echo "FAIL $src expected a lexical error"
        fail=1
    elif ! diff -u "$errf" "$err"; then
        echo "FAIL $src stderr"
        fail=1
    elif ! diff -u "$exp" "$got"; then
        echo "FAIL $src stdout"
        fail=1
    else
        echo "ok   $src"
    fi
    rm -f "$got" "$err"
}

check_ok tests/lex/keywords.lang tests/lex/keywords.exp
check_ok tests/lex/operators.lang tests/lex/operators.exp
check_ok tests/lex/punct.lang tests/lex/punct.exp
check_ok tests/lex/numbers.lang tests/lex/numbers.exp
check_ok tests/lex/literals.lang tests/lex/literals.exp
check_ok tests/lex/comments.lang tests/lex/comments.exp
check_ok tests/lex/event_snip.lang tests/lex/event_snip.exp

empty=$(mktemp)
check_err tests/lex/err/bad_char.lang tests/lex/err/bad_char.exp tests/lex/err/bad_char.err
check_err tests/lex/err/amp.lang tests/lex/err/amp.exp tests/lex/err/amp.err
check_err tests/lex/err/unterminated_comment.lang "$empty" tests/lex/err/unterminated_comment.err
check_err tests/lex/err/unterminated_string.lang "$empty" tests/lex/err/unterminated_string.err
check_err tests/lex/err/unterminated_char.lang "$empty" tests/lex/err/unterminated_char.err
check_err tests/lex/err/empty_char.lang "$empty" tests/lex/err/empty_char.err
check_err tests/lex/err/multi_char.lang "$empty" tests/lex/err/multi_char.err
check_err tests/lex/err/bad_escape.lang "$empty" tests/lex/err/bad_escape.err
check_err tests/lex/err/bad_string.lang "$empty" tests/lex/err/bad_string.err
check_err tests/lex/err/overflow.lang "$empty" tests/lex/err/overflow.err
rm -f "$empty"

big=$(mktemp)
awk 'BEGIN { s = ""; for (i = 0; i < 400; i++) s = s "9"; print s ".0" }' >"$big"
got=$(mktemp)
err=$(mktemp)
./trace --tokens "$big" >"$got" 2>"$err"
status=$?
if [ "$status" -eq 0 ] || ! grep -q "lexical: real out of range" "$err" || grep -q "REAL_LIT" "$got"; then
    echo "FAIL real overflow"
    cat "$err"
    fail=1
else
    echo "ok   real overflow"
fi
rm -f "$big" "$got" "$err"

crlf=$(mktemp)
printf 'num\r\nevent\r\n' >"$crlf"
got=$(mktemp)
err=$(mktemp)
./trace --tokens "$crlf" >"$got" 2>"$err"
status=$?
printf '1:1 NUM num\n2:1 EVENT event\n' >"$crlf.exp"
if [ "$status" -ne 0 ] || [ -s "$err" ] || ! diff -u "$crlf.exp" "$got"; then
    echo "FAIL crlf"
    cat "$err"
    diff -u "$crlf.exp" "$got" || true
    fail=1
else
    echo "ok   crlf"
fi
rm -f "$crlf" "$crlf.exp" "$got" "$err"

for src in tests/00_acceptance.lang tests/01_precedence.lang tests/02_investigate.lang tests/03_events.lang tests/11_syntax.lang; do
    got=$(mktemp)
    err=$(mktemp)
    ./trace --tokens "$src" >"$got" 2>"$err"
    status=$?
    if [ "$status" -ne 0 ] || [ -s "$err" ] || [ ! -s "$got" ]; then
        echo "FAIL $src"
        cat "$err"
        fail=1
    else
        echo "ok   $src"
    fi
    rm -f "$got" "$err"
done

got=$(mktemp)
./trace --tokens tests/00_acceptance.lang >"$got"
for need in "FN fn" "REAL_LIT 1.5" "CHAR_LIT 'S'" "TEXT_LIT \"hit\"" "YES yes" "FOR for" "WHILE while" "DO do" "SWITCH switch"; do
    if ! grep -F -q "$need" "$got"; then
        echo "FAIL 00 missing $need"
        fail=1
    fi
done
rm -f "$got"

got=$(mktemp)
./trace --tokens tests/03_events.lang >"$got"
for need in "EVENT event" "DOT ." "TEXT_LIT \"write\"" "TEXT_LIT \"/tmp/x\"" "IDENT parent" "IDENT op"; do
    if ! grep -F -q "$need" "$got"; then
        echo "FAIL 03 missing $need"
        fail=1
    fi
done
rm -f "$got"

./trace --ast tests/00_acceptance.lang >/tmp/trace-ast-out 2>/tmp/trace-ast-err
status=$?
if [ "$status" -ne 0 ] || ! grep -q "Program" /tmp/trace-ast-out; then
    echo "FAIL --ast acceptance program"
    fail=1
else
    echo "ok   --ast acceptance program"
fi

./trace --ast tests/parser_calls.lang >/tmp/trace-calls-out 2>/tmp/trace-calls-err
status=$?
if [ "$status" -ne 0 ] \
    || ! grep -F -q "Call(zero)" /tmp/trace-calls-out \
    || ! grep -F -q "Call(one, 7)" /tmp/trace-calls-out \
    || ! grep -F -q "Call(many, 1, Call(one, 2))" /tmp/trace-calls-out; then
    echo "FAIL call AST arguments"
    fail=1
else
    echo "ok   call AST arguments"
fi

./trace --ast tests/parser_syntax_cleanup.lang >/tmp/trace-cleanup-out 2>/tmp/trace-cleanup-err
status=$?
if [ "$status" -eq 0 ] || ! grep -q ": syntax:" /tmp/trace-cleanup-err; then
    echo "FAIL syntax-error cleanup fixture"
    fail=1
else
    echo "ok   syntax-error cleanup fixture"
fi

./trace --tokens tests/lex/missing.lang >/tmp/trace-miss-out 2>/tmp/trace-miss-err
status=$?
if [ "$status" -eq 0 ] || ! grep -q "cannot open file" /tmp/trace-miss-err; then
    echo "FAIL missing file"
    fail=1
else
    echo "ok   missing file"
fi

./trace --ast tests/11_syntax.lang >/tmp/trace-syn-out 2>/tmp/trace-syn-err
status=$?
if [ "$status" -eq 0 ] || ! grep -q ": syntax:" /tmp/trace-syn-err; then
    echo "FAIL 11_syntax"
    fail=1
else
    echo "ok   11_syntax"
fi

for src in tests/12_undeclared.lang tests/13_redeclare.lang tests/14_types.lang tests/15_call.lang; do
    ./trace --tac "$src" >/tmp/trace-sem-out 2>/tmp/trace-sem-err
    status=$?
    if [ "$status" -eq 0 ] || ! grep -q ": semantic:" /tmp/trace-sem-err; then
        echo "FAIL $src"
        cat /tmp/trace-sem-err
        fail=1
    else
        echo "ok   $src"
    fi
done

check_run() {
    src=$1
    exp=$2
    got=$(mktemp)
    err=$(mktemp)
    ./trace --run "$src" >"$got" 2>"$err"
    status=$?
    printf '%s' "$exp" >"$got.exp"
    if [ "$status" -ne 0 ] || [ -s "$err" ] || ! diff -u "$got.exp" "$got"; then
        echo "FAIL --run $src"
        cat "$err"
        diff -u "$got.exp" "$got" || true
        fail=1
    else
        echo "ok   --run $src"
    fi
    rm -f "$got" "$got.exp" "$err"
}

check_run tests/01_precedence.lang '1
'
check_run tests/02_investigate.lang '2
'
check_run tests/03_events.lang '3
'
check_run tests/parser_calls.lang '0
7
3
'
check_run tests/16_runtime.lang '9
4
4
abc
2.5
no
7
120
10
-3
4
8
0
'

./trace --asm tests/01_precedence.lang >/tmp/trace-asm-out 2>/tmp/trace-asm-err
status=$?
if [ "$status" -ne 0 ] || ! grep -q "^cost " /tmp/trace-asm-out; then
    echo "FAIL --asm cost"
    fail=1
else
    echo "ok   --asm cost"
fi

if [ "$fail" -ne 0 ]; then
    echo "trace suite failed: lexer, parser, semantic errors, run oracles, and asm cost"
    exit 1
fi
echo "trace suite passed: lexer, parser, semantic errors, run oracles, and asm cost"
exit 0
