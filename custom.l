%{
#include "custom.tab.h"
#include "trace_lex.h"

#include <errno.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

static int line_no = 1;
static int col_no = 1;
static int err_count = 0;
static const char *src_name = "<stdin>";

static int lit_line;
static int lit_col;
static int lit_bad;
static int comment_line;
static int comment_col;
static int chr_seen;
static int chr_val;

static char *sbuf;
static size_t slen;
static size_t scap;

static void loc_sync(void);
static void lex_error(const char *message);
static void str_add(unsigned char c);
static void chr_put(int value);
static void chr_abort(void);
static void str_abort(void);

#define YY_USER_ACTION loc_sync();
%}

%option noyywrap nounput noinput nodefault 8bit

%x BLOCK STR CHR

%%

[ \t\f]+          { }
\r\n|\n|\r        { }
"//"[^\n\r]*      { }

"/*"              {
                    comment_line = yylloc.first_line;
                    comment_col = yylloc.first_column;
                    BEGIN(BLOCK);
                  }
<BLOCK>"*/"       { BEGIN(INITIAL); }
<BLOCK>\r\n       { }
<BLOCK>\n         { }
<BLOCK>\r         { }
<BLOCK>.          { }
<BLOCK><<EOF>>    {
                    yylloc.first_line = comment_line;
                    yylloc.first_column = comment_col;
                    lex_error("unterminated comment");
                    BEGIN(INITIAL);
                  }

"num"             { return NUM; }
"real"            { return REAL; }
"char"            { return CHAR; }
"text"            { return TEXT; }
"bool"            { return BOOL; }
"event"           { return EVENT; }
"yes"             { return YES; }
"no"              { return NO; }
"if"              { return IF; }
"else"            { return ELSE; }
"switch"          { return SWITCH; }
"case"            { return CASE; }
"default"         { return DEFAULT; }
"for"             { return FOR; }
"while"           { return WHILE; }
"do"              { return DO; }
"fn"              { return FN; }
"return"          { return RETURN; }
"read"            { return READ; }
"write"           { return WRITE; }

[A-Za-z_][A-Za-z0-9_]* {
                    /* Caller owns the copy. It does not alias yytext. */
                    char *copy = (char *)malloc(strlen(yytext) + 1);
                    if (!copy) {
                        lex_error("out of memory");
                    } else {
                        memcpy(copy, yytext, strlen(yytext) + 1);
                        yylval.str = copy;
                        return IDENT;
                    }
                  }

[0-9]+\.[0-9]+    {
                    char *end = NULL;
                    errno = 0;
                    double value = strtod(yytext, &end);
                    if (end == yytext || *end != '\0' || errno == ERANGE) {
                        lex_error("real out of range");
                    } else {
                        yylval.real = value;
                        return REAL_LIT;
                    }
                  }

[0-9]+            {
                    /* Unary minus is its own token, so the literal is non-negative.
                       num is signed 32-bit. 2147483648 is not a token. */
                    char *end = NULL;
                    errno = 0;
                    long value = strtol(yytext, &end, 10);
                    if (end == yytext || *end != '\0' || errno == ERANGE
                        || value > (long)INT32_MAX) {
                        lex_error("integer out of range");
                    } else {
                        yylval.num = (int)value;
                        return INT_LIT;
                    }
                  }

"'"               {
                    lit_line = yylloc.first_line;
                    lit_col = yylloc.first_column;
                    lit_bad = 0;
                    chr_seen = 0;
                    chr_val = 0;
                    BEGIN(CHR);
                  }
<CHR>"\\n"        { chr_put('\n'); }
<CHR>"\\t"        { chr_put('\t'); }
<CHR>"\\\\"       { chr_put('\\'); }
<CHR>"\\'"        { chr_put('\''); }
<CHR>"\\\""       { chr_put('"'); }
<CHR>"\\".        {
                    lex_error("invalid escape");
                    lit_bad = 1;
                    chr_seen++;
                  }
<CHR>\r\n         { chr_abort(); }
<CHR>\n           { chr_abort(); }
<CHR>\r           { chr_abort(); }
<CHR><<EOF>>      { chr_abort(); }
<CHR>"'"          {
                    BEGIN(INITIAL);
                    yylloc.first_line = lit_line;
                    yylloc.first_column = lit_col;
                    if (lit_bad) {
                        /* Escape or extra character was already reported. */
                    } else if (chr_seen == 0) {
                        lex_error("empty character literal");
                    } else if (chr_seen > 1) {
                        lex_error("multi-character literal");
                    } else {
                        yylval.ch = chr_val;
                        return CHAR_LIT;
                    }
                  }
<CHR>.            { chr_put((unsigned char)yytext[0]); }

"\""              {
                    lit_line = yylloc.first_line;
                    lit_col = yylloc.first_column;
                    slen = 0;
                    lit_bad = 0;
                    if (scap == 0) {
                        scap = 64;
                        sbuf = (char *)malloc(scap);
                        if (!sbuf) {
                            scap = 0;
                            lex_error("out of memory");
                            lit_bad = 1;
                        }
                    }
                    if (sbuf) {
                        sbuf[0] = '\0';
                    }
                    BEGIN(STR);
                  }
<STR>"\\n"        { str_add('\n'); }
<STR>"\\t"        { str_add('\t'); }
<STR>"\\\\"       { str_add('\\'); }
<STR>"\\'"        { str_add('\''); }
<STR>"\\\""       { str_add('"'); }
<STR>"\\".        {
                    lex_error("invalid escape");
                    lit_bad = 1;
                  }
<STR>\r\n         { str_abort(); }
<STR>\n           { str_abort(); }
<STR>\r           { str_abort(); }
<STR><<EOF>>      { str_abort(); }
<STR>"\""         {
                    BEGIN(INITIAL);
                    if (!lit_bad && sbuf) {
                        char *copy = (char *)malloc(slen + 1);
                        if (!copy) {
                            lex_error("out of memory");
                        } else {
                            memcpy(copy, sbuf, slen + 1);
                            yylval.str = copy;
                            yylloc.first_line = lit_line;
                            yylloc.first_column = lit_col;
                            return TEXT_LIT;
                        }
                    }
                  }
<STR>.            { str_add((unsigned char)yytext[0]); }

">="              { return GE; }
"<="              { return LE; }
"=="              { return EQ; }
"!="              { return NE; }
"&&"              { return AND; }
"||"              { return OR; }

"+"               { return PLUS; }
"-"               { return MINUS; }
"*"               { return STAR; }
"/"               { return SLASH; }
"%"               { return PERCENT; }
">"               { return GT; }
"<"               { return LT; }
"!"               { return NOT; }
"="               { return ASSIGN; }
"("               { return LPAREN; }
")"               { return RPAREN; }
"["               { return LBRACK; }
"]"               { return RBRACK; }
"{"               { return LBRACE; }
"}"               { return RBRACE; }
";"               { return SEMI; }
","               { return COMMA; }
":"               { return COLON; }
"."               { return DOT; }

.                 { lex_error("invalid character"); }

%%

static void loc_sync(void) {
    int start_line = line_no;
    int start_col = col_no;
    int end_line = line_no;
    int end_col = col_no;
    int i;

    if (yyleng == 0) {
        yylloc.first_line = start_line;
        yylloc.first_column = start_col;
        yylloc.last_line = start_line;
        yylloc.last_column = start_col;
        return;
    }

    for (i = 0; i < yyleng; i++) {
        end_line = line_no;
        end_col = col_no;
        if (yytext[i] == '\r') {
            line_no++;
            col_no = 1;
            if (i + 1 < yyleng && yytext[i + 1] == '\n') {
                i++;
            }
        } else if (yytext[i] == '\n') {
            line_no++;
            col_no = 1;
        } else {
            col_no++;
        }
    }

    yylloc.first_line = start_line;
    yylloc.first_column = start_col;
    yylloc.last_line = end_line;
    yylloc.last_column = end_col;
}

static void lex_error(const char *message) {
    fprintf(stderr, "%s:%d:%d: lexical: %s\n",
            src_name, yylloc.first_line, yylloc.first_column, message);
    err_count++;
}

void trace_lexer_open(FILE *fp, const char *filename) {
    src_name = filename ? filename : "<stdin>";
    line_no = 1;
    col_no = 1;
    err_count = 0;
    yyrestart(fp);
    BEGIN(INITIAL);
}

int trace_lexer_errors(void) {
    return err_count;
}

static void str_add(unsigned char c) {
    char *grown;
    size_t next;

    if (lit_bad || !sbuf) {
        return;
    }
    if (slen + 1 >= scap) {
        next = scap * 2;
        grown = (char *)realloc(sbuf, next);
        if (!grown) {
            lex_error("out of memory");
            lit_bad = 1;
            return;
        }
        sbuf = grown;
        scap = next;
    }
    sbuf[slen++] = (char)c;
    sbuf[slen] = '\0';
}

static void chr_abort(void) {
    yylloc.first_line = lit_line;
    yylloc.first_column = lit_col;
    lex_error("unterminated character literal");
    BEGIN(INITIAL);
}

static void str_abort(void) {
    yylloc.first_line = lit_line;
    yylloc.first_column = lit_col;
    lex_error("unterminated string");
    BEGIN(INITIAL);
}

static void chr_put(int value) {
    if (chr_seen == 0) {
        chr_val = value;
        chr_seen = 1;
        return;
    }
    if (!lit_bad) {
        lex_error("multi-character literal");
    }
    lit_bad = 1;
    chr_seen++;
}
