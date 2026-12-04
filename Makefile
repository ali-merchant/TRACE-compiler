CC = gcc
CFLAGS = -Wall -Wextra -std=c11 -g -D_POSIX_C_SOURCE=200809L
LEX = flex
BISON = bison

.PHONY: all test clean
all: trace

custom.tab.c custom.tab.h: custom.y ast.h
	$(BISON) -d -v custom.y

lex.yy.c: custom.l custom.tab.h trace_lex.h
	$(LEX) -o lex.yy.c custom.l

trace: main.c ast.c sem.c tac.c opt.c vm.c lex.yy.c custom.tab.c custom.tab.h trace_lex.h ast.h sem.h tac.h opt.h vm.h
	$(CC) $(CFLAGS) -DTRACE_LINK_PARSER -o trace main.c ast.c sem.c tac.c opt.c vm.c lex.yy.c custom.tab.c -lm

test: trace
	sh tests/lex/check.sh

clean:
	rm -f trace lex.yy.c custom.tab.c custom.tab.h custom.output
