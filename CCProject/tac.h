#ifndef TAC_H
#define TAC_H

#include "sem.h"
#include <stdio.h>

typedef enum {
    TAC_COPY, TAC_BIN, TAC_UN, TAC_LOAD, TAC_FIELD, TAC_STORE,
    TAC_PARAM, TAC_CALL, TAC_RET, TAC_LABEL, TAC_IFZ, TAC_GOTO,
    TAC_READ, TAC_WRITE
} TacOp;

typedef enum {
    OPND_NONE, OPND_NAME, OPND_NUM, OPND_REAL, OPND_CHAR, OPND_TEXT, OPND_BOOL, OPND_EVENT
} OpndKind;

typedef struct Operand {
    OpndKind kind;
    char *name;
    int num;
    double real;
    int ch;
    char *text;
    int boolean;
    int ev_id, ev_seq, ev_pid, ev_parent;
    char *ev_op, *ev_target;
} Operand;

typedef struct Instr {
    TacOp op;
    Operand dst, a, b;
    int oper;
    char *label;
    char *field;
    char *call_name;
    int nargs;
    int line, col;
    DataType type;
} Instr;

typedef struct TacProg {
    Instr *code;
    int n, cap;
} TacProg;

TacProg *tac_lower(Program *program, SemResult *sem);
void tac_print(const TacProg *prog, FILE *out);
void tac_free(TacProg *prog);
void tac_operand_clear(Operand *op);
Operand tac_clone(const Operand *op);

#endif
