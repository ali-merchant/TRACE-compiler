#ifndef TRACE_LEX_H
#define TRACE_LEX_H

#include <stdio.h>

/* Open fp as the next source file. filename is used in diagnostics and
   must stay alive until the scan finishes. Resets line, column, and the
   error count. */
void trace_lexer_open(FILE *fp, const char *filename);

/* Number of lexical errors reported since the matching trace_lexer_open. */
int trace_lexer_errors(void);

int yylex(void);

#endif
