
#include <stdio.h>
#include <stdlib.h>
#include "ast.h"

/*
 * Adds a node at the end of an AST linked list.
 * Returns the head of the updated list.
 */
NodeList *ast_list_append(NodeList *list, Node *node)
{
    NodeList *new_node = malloc(sizeof(NodeList));

    if (new_node == NULL) {
        fprintf(stderr, "Error: AST memory allocation failed\n");
        exit(EXIT_FAILURE);
    }

    new_node->node = node;
    new_node->next = NULL;

    /* If list is empty, new node becomes the head. */
    if (list == NULL) {
        return new_node;
    }

    /* Otherwise, move to the last node. */
    NodeList *current = list;

    while (current->next != NULL) {
        current = current->next;
    }

    current->next = new_node;

    return list;
}
