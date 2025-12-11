import { useState, useEffect, useRef } from 'react'
import './App.css'

const DEFAULT_PROMPT = `You are a medical text parser. Extract lymph node names from pathology text.

RULES:
1. Do NOT correct any typos or spelling errors in the text itself.
2. NORMALIZE FORMAT: When you see "LN#1, #3, #4sb" pattern, the standalone "#N" or "#Na" (where N is number and a is optional letter suffix) should be converted to "LN#N" or "LN#Na". This is format normalization, not typo correction.
3. For other naming conventions (like "Rt. level #1"), keep them exactly as written.

Example 1:
Input: 4. 캔에 담긴 "LN#1, #3, #4sb, #4d, #5, #6, #7, #8a, #9, #11d, #12a"라고 표기되어 온 신선상태의 연부조직임.
Output: ["LN#1", "LN#3", "LN#4sb", "LN#4d", "LN#5", "LN#6", "LN#7", "LN#8a", "LN#9", "LN#11d", "LN#12a"]
(Note: #3 became LN#3, #4sb became LN#4sb, etc.)

Example 2:
Input: 2. "Rt. non-sentinel LN #4, Rt. level #1, Rt. level #2"라고 표기되어 온 신선상태의 절제된 연부조직임.
Output: ["Rt. non-sentinel LN #4", "Rt. level #1", "Rt. level #2"]
(Note: These have their own naming convention, so kept as-is)`

function App() {
  const [apiKey, setApiKey] = useState('')
  const [systemPrompt, setSystemPrompt] = useState(DEFAULT_PROMPT)
  const [inputText, setInputText] = useState('')
  const [manualNodes, setManualNodes] = useState([])
  const [apiNodes, setApiNodes] = useState([])
  const [isAnalyzing, setIsAnalyzing] = useState(false)
  const [result, setResult] = useState('')
  const [showResult, setShowResult] = useState(false)
  const [toast, setToast] = useState({ show: false, message: '' })
  const [showPromptEditor, setShowPromptEditor] = useState(false)

  // Add row input state
  const [newName, setNewName] = useState('')
  const [newPositive, setNewPositive] = useState('')
  const [newTotal, setNewTotal] = useState('')

  const nameInputRef = useRef(null)
  const positiveInputRef = useRef(null)
  const totalInputRef = useRef(null)

  // Load saved data from localStorage
  useEffect(() => {
    const savedKey = localStorage.getItem('openai_api_key')
    if (savedKey) setApiKey(savedKey)

    const savedPrompt = localStorage.getItem('autolympho_prompt')
    if (savedPrompt) setSystemPrompt(savedPrompt)
  }, [])

  const showToastMessage = (message) => {
    setToast({ show: true, message })
    setTimeout(() => setToast({ show: false, message: '' }), 2000)
  }

  const saveApiKey = () => {
    if (apiKey.trim()) {
      localStorage.setItem('openai_api_key', apiKey.trim())
      showToastMessage('API Key saved!')
    }
  }

  const savePrompt = () => {
    localStorage.setItem('autolympho_prompt', systemPrompt)
    showToastMessage('Prompt saved!')
  }

  const resetPrompt = () => {
    setSystemPrompt(DEFAULT_PROMPT)
    localStorage.setItem('autolympho_prompt', DEFAULT_PROMPT)
    showToastMessage('Prompt reset to default!')
  }

  const analyzeText = async () => {
    if (!apiKey.trim()) {
      alert('Please enter your OpenAI API key first.')
      return
    }
    if (!inputText.trim()) {
      alert('Please enter text to analyze.')
      return
    }

    setIsAnalyzing(true)

    try {
      const response = await fetch('https://api.openai.com/v1/responses', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${apiKey}`
        },
        body: JSON.stringify({
          model: 'gpt-5.1-2025-11-13',
          input: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: inputText }
          ],
          reasoning: { effort: 'low' },
          text: {
            format: {
              type: 'json_schema',
              name: 'lymph_nodes',
              strict: true,
              schema: {
                type: 'object',
                properties: {
                  lymph_nodes: {
                    type: 'array',
                    items: { type: 'string' },
                    description: 'List of lymph node names extracted from the input text'
                  }
                },
                required: ['lymph_nodes'],
                additionalProperties: false
              }
            }
          }
        })
      })

      const data = await response.json()

      if (data.error) {
        throw new Error(data.error.message)
      }

      const outputText = data.output?.find(o => o.type === 'message')?.content?.find(c => c.type === 'output_text')?.text
      const parsed = JSON.parse(outputText)
      const names = parsed.lymph_nodes

      // Add new nodes that don't already exist
      const newNodes = names
        .filter(name => !apiNodes.find(ln => ln.name === name))
        .map(name => ({ name, positive: '', total: '' }))

      setApiNodes(prev => [...prev, ...newNodes])

    } catch (error) {
      alert('Error: ' + error.message)
    } finally {
      setIsAnalyzing(false)
    }
  }

  const handleNameKeyDown = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      if (newName.trim()) {
        positiveInputRef.current?.focus()
      }
    }
  }

  const handleNameChange = (value) => {
    setNewName(value)
  }

  const handlePositiveChange = (value) => {
    setNewPositive(value)
  }

  const handleTotalChange = (value) => {
    setNewTotal(value)
  }

  const handleNumberKeyDown = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      // Create row if name exists
      if (newName.trim()) {
        setManualNodes(prev => [...prev, {
          name: newName.trim(),
          positive: newPositive,
          total: newTotal
        }])
      }
      setNewName('')
      setNewPositive('')
      setNewTotal('')
      nameInputRef.current?.focus()
    }
  }

  const updateManualNode = (index, field, value) => {
    setManualNodes(prev => prev.map((node, i) =>
      i === index ? { ...node, [field]: value } : node
    ))
  }

  const handleManualRowNameChange = (index, value) => {
    setManualNodes(prev => {
      const isLastRow = index === prev.length - 1
      const wasBlank = prev[index].name === ''

      // If name is erased and it's not the last row, delete the row
      if (!value && !isLastRow) {
        return prev.filter((_, i) => i !== index)
      }

      const updated = prev.map((node, i) =>
        i === index ? { ...node, name: value } : node
      )

      // If this is the last row and user started typing, add a blank row
      if (isLastRow && wasBlank && value) {
        return [...updated, { name: '', positive: '', total: '' }]
      }
      return updated
    })
  }

  const deleteManualNode = (index) => {
    setManualNodes(prev => prev.filter((_, i) => i !== index))
  }

  const updateApiNode = (index, field, value) => {
    setApiNodes(prev => prev.map((node, i) =>
      i === index ? { ...node, [field]: value } : node
    ))
  }

  const deleteApiNode = (index) => {
    setApiNodes(prev => prev.filter((_, i) => i !== index))
  }

  const generateResult = () => {
    // Auto-confirm pending input if there's a name
    let finalManualNodes = manualNodes
    if (newName.trim()) {
      const name = newName.trim()
      finalManualNodes = [...manualNodes, { name, positive: newPositive, total: newTotal }]
      setManualNodes(finalManualNodes)
      setNewName('')
      setNewPositive('')
      setNewTotal('')
    }

    const allNodes = [...finalManualNodes, ...apiNodes]

    if (allNodes.length === 0) {
      alert('No lymph nodes to generate.')
      return
    }

    let totalPositive = 0
    let totalExamined = 0
    const details = []

    allNodes.forEach(ln => {
      const pos = parseInt(ln.positive) || 0
      const tot = parseInt(ln.total) || 0
      totalPositive += pos
      totalExamined += tot
      details.push(`${ln.name}, ${pos}/${tot}`)
    })

    const resultText = `- Number of metastatic lymph nodes: ${totalPositive}
- Number of examined lymph nodes: ${totalExamined}
  (${details.join('; ')})`

    setResult(resultText)
    setShowResult(true)

    // Save log
    const logs = JSON.parse(localStorage.getItem('autolympho_logs') || '[]')
    logs.push({
      timestamp: new Date().toISOString(),
      input: inputText,
      output: resultText
    })
    localStorage.setItem('autolympho_logs', JSON.stringify(logs))

    // Copy to clipboard
    navigator.clipboard.writeText(resultText).then(() => {
      showToastMessage('Copied to clipboard!')
    }).catch(err => {
      console.error('Failed to copy:', err)
    })
  }

  return (
    <div className="container">
      <h1>Autolympho</h1>
      <p className="subtitle">Lymph Node Counter for Pathologists</p>

      {/* API Key Section */}
      <div className="card">
        <div className="section-title">OpenAI API Key</div>
        <div className="api-key-section">
          <input
            type="password"
            value={apiKey}
            onChange={(e) => setApiKey(e.target.value)}
            placeholder="sk-..."
          />
          <button className="btn btn-primary" onClick={saveApiKey}>Save</button>
        </div>
      </div>

      {/* System Prompt Section */}
      <div className="card">
        <div className="section-title" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span>System Prompt (GPT-5.1)</span>
          <button
            className="btn-toggle"
            onClick={() => setShowPromptEditor(!showPromptEditor)}
          >
            {showPromptEditor ? 'Hide' : 'Edit'}
          </button>
        </div>
        {showPromptEditor && (
          <>
            <textarea
              className="prompt-textarea"
              value={systemPrompt}
              onChange={(e) => setSystemPrompt(e.target.value)}
              rows={12}
            />
            <div className="btn-row">
              <button className="btn btn-primary" onClick={savePrompt}>Save Prompt</button>
              <button className="btn btn-secondary" onClick={resetPrompt}>Reset to Default</button>
            </div>
          </>
        )}
      </div>

      {/* Input Section */}
      <div className="card">
        <div className="section-title">Input Text</div>
        <textarea
          value={inputText}
          onChange={(e) => setInputText(e.target.value)}
          placeholder={'림프절 정보가 담긴 텍스트를 입력하세요...\n예: 4. 캔에 담긴 "LN#1, #3, #4sb, #4d, #5, #6, #7, #8a, #9, #11d, #12a"라고 표기되어 온 신선상태의 연부조직임.'}
        />
        <div className="btn-row">
          <button
            className="btn btn-primary"
            onClick={analyzeText}
            disabled={isAnalyzing}
          >
            {isAnalyzing ? <><span className="loading"></span> Analyzing...</> : 'Analyze'}
          </button>
        </div>
      </div>

      {/* Lymph Node Table Section */}
      <div className="card">
        <div className="section-title">Lymph Nodes</div>
        <div className="ln-table">
          <div className="ln-header">
            <span>Name</span>
            <span style={{ textAlign: 'center' }}>Positive</span>
            <span style={{ textAlign: 'center' }}>Total</span>
            <span></span>
          </div>

          {/* Manual Rows */}
          {manualNodes.map((node, index) => (
            <div key={`manual-${index}`} className="ln-row manual-row">
              <input
                type="text"
                className="ln-name"
                value={node.name}
                onChange={(e) => handleManualRowNameChange(index, e.target.value)}
              />
              <input
                type="number"
                min="0"
                value={node.positive}
                onChange={(e) => updateManualNode(index, 'positive', e.target.value)}
                placeholder="0"
              />
              <input
                type="number"
                min="0"
                value={node.total}
                onChange={(e) => updateManualNode(index, 'total', e.target.value)}
                placeholder="0"
              />
              <button className="delete-btn" onClick={() => deleteManualNode(index)} tabIndex={-1}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M18 6L6 18M6 6l12 12"/>
                </svg>
              </button>
            </div>
          ))}

          {/* Add Row Input */}
          <div className="ln-row add-row">
            <input
              ref={nameInputRef}
              type="text"
              value={newName}
              onChange={(e) => handleNameChange(e.target.value)}
              onKeyDown={handleNameKeyDown}
              placeholder="직접 추가"
            />
            <input
              ref={positiveInputRef}
              type="number"
              min="0"
              value={newPositive}
              onChange={(e) => handlePositiveChange(e.target.value)}
              onKeyDown={handleNumberKeyDown}
              disabled={!newName.trim()}
              style={{ opacity: newName.trim() ? 1 : 0.3 }}
              placeholder="0"
            />
            <input
              ref={totalInputRef}
              type="number"
              min="0"
              value={newTotal}
              onChange={(e) => handleTotalChange(e.target.value)}
              onKeyDown={handleNumberKeyDown}
              disabled={!newName.trim()}
              style={{ opacity: newName.trim() ? 1 : 0.3 }}
              placeholder="0"
            />
            <div style={{ width: 40 }}></div>
          </div>

          <div className="divider"></div>

          {/* API Rows */}
          {apiNodes.length === 0 && manualNodes.length === 0 ? (
            <div className="empty-state">
              분석 버튼을 눌러 림프절을 추출하거나,<br/>위에서 직접 추가하세요.
            </div>
          ) : (
            apiNodes.map((node, index) => (
              <div key={`api-${index}`} className="ln-row">
                <input
                  type="text"
                  className="ln-name"
                  value={node.name}
                  onChange={(e) => updateApiNode(index, 'name', e.target.value)}
                  tabIndex={-1}
                  readOnly
                />
                <input
                  type="number"
                  min="0"
                  value={node.positive}
                  onChange={(e) => updateApiNode(index, 'positive', e.target.value)}
                  placeholder="0"
                />
                <input
                  type="number"
                  min="0"
                  value={node.total}
                  onChange={(e) => updateApiNode(index, 'total', e.target.value)}
                  placeholder="0"
                />
                <button className="delete-btn" onClick={() => deleteApiNode(index)} tabIndex={-1}>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M18 6L6 18M6 6l12 12"/>
                  </svg>
                </button>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Generate Section */}
      <div className="card">
        <div className="btn-row" style={{ marginTop: 0 }}>
          <button className="btn btn-success" onClick={generateResult}>
            Generate & Copy
          </button>
        </div>
        {showResult && (
          <div style={{ marginTop: 20 }}>
            <div className="section-title">Result</div>
            <div className="result-box">{result}</div>
          </div>
        )}
      </div>

      {/* Toast */}
      <div className={`copied-toast ${toast.show ? 'show' : ''}`}>
        {toast.message}
      </div>
    </div>
  )
}

export default App
