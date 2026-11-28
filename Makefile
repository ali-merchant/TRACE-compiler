# Lexer driver. bison -d writes the token header. custom.tab.c is not
# linked until the placeholder grammar in custom.y is replaced.
CC = gcc
CFLAGS = -Wall -Wextra -std=c11 -g -D_POSIX_C_SOURCE=200809L
LEX = flex
BISON = bison

.PHONY: all test clean

all: trace

custom.tab.c custom.tab.h: custom.y
	$(BISON) -d -v custom.y

lex.yy.c: custom.l custom.tab.h trace_lex.h
	$(LEX) -o lex.yy.c custom.l

trace: main.c lex.yy.c custom.tab.h trace_lex.h
	$(CC) $(CFLAGS) -o trace main.c lex.yy.c

test: trace
	sh tests/lex/check.sh

clean:
	rm -f trace lex.yy.c custom.tab.c custom.tab.h custom.output
