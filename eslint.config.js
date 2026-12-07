import js from '@eslint/js'
import globals from 'globals'

export default [
  {ignores:['dist/**','node_modules/**','data/**']},
  js.configs.recommended,
  {files:['**/*.{js,jsx}'],languageOptions:{ecmaVersion:'latest',sourceType:'module',
    parserOptions:{ecmaFeatures:{jsx:true}},globals:{...globals.browser,...globals.node,...globals.serviceworker}},
    rules:{'no-unused-vars':['error',{argsIgnorePattern:'^_',varsIgnorePattern:'^[A-Z_]|^board$|^messages$|^reports$|^account$|^password$'}]}},
]
